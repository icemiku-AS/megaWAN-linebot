// 群組接話資格、LINE 重送去重與送達後的續問視窗。鎖內只操作有界狀態。

const CHAT_WEBHOOK_EVENT_TTL_MS = 20 * 60 * 1000;
const MAX_RECENT_LINE_REPLIES = 8;
const MAX_RECENT_LINE_HANDOFF_STOPS = 8;
const MAX_ACTIVE_LINE_SEARCH_CLARIFICATIONS = 24;
const CHAT_EASTER_EGG_STATE_PROPERTY = 'CHAT_EASTER_EGG_STATE';

function getLineChatStateKey_(conversationId) {
  return isValidLineConversationId_(conversationId) ? 'LINE_CHAT_STATE_' + computeSha256Text_(conversationId) : '';
}

function readLineChatState_(key) {
  if (!key) return null;
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(key);
    if (!raw) return {};
    const state = JSON.parse(raw);
    return state && typeof state === 'object' && !Array.isArray(state) ? state : null;
  } catch (ignore) { return null; }
}

function resetLineChatStateLocked_(conversationId) {
  const key = getLineChatStateKey_(conversationId);
  if (!key) return;
  PropertiesService.getScriptProperties().setProperty(key, JSON.stringify({
    resetId: Utilities.getUuid(), resetAtMs: Date.now()
  }));
}

function claimLineWebhookEvent_(key, eventId) {
  if (!key || typeof eventId !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(eventId)) return 'invalid';
  const receiptKey = key.replace('LINE_CHAT_STATE_', 'LINE_WEBHOOK_EVENTS_');
  try {
    const props = PropertiesService.getScriptProperties();
    const isLive = function(entry) {
      return Array.isArray(entry) && entry[1] > Date.now() - CHAT_WEBHOOK_EVENT_TTL_MS;
    };
    const read = function() { return JSON.parse(props.getProperty(receiptKey) || '[]').filter(isLive); };
    const isDuplicate = function(entries) { return entries.some(function(entry) { return entry[0] === eventId; }); };
    if (isDuplicate(read())) return 'duplicate';
    const claim = function() {
      const entries = read();
      if (isDuplicate(entries)) return { status: 'duplicate' };
      entries.push([eventId, Date.now()]);
      props.setProperty(receiptKey, JSON.stringify(entries.slice(-120)));
      return { status: 'accepted' };
    };
    // tryLock 已含等待，僅在確定未取得鎖、沒有寫入時再試一次。
    const result = withDataMutationLock_(claim, 300);
    return result.status === 'busy' ? withDataMutationLock_(claim, 300).status : result.status;
  } catch (ignore) { return 'busy'; }
}

function isLineBotMention_(message) {
  const mentions = message.mention && message.mention.mentionees;
  return Array.isArray(mentions) && mentions.some(function(target) { return target && target.isSelf === true; });
}

function readChatEasterEggState_() {
  const raw = PropertiesService.getScriptProperties().getProperty(CHAT_EASTER_EGG_STATE_PROPERTY);
  const state = JSON.parse(raw || '{}');
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('Invalid chat cooldown state.');
  return state;
}

function isChatInterjectionAvailable_(key, now) {
  if (!key) return false;
  try { return !(readChatEasterEggState_()[key] > now); }
  catch (ignore) { return false; }
}

function isLineQuoteOfDeliveredBot_(event, state, quote, before) {
  if (!state) return false;
  const replies = Array.isArray(state.replies) ? state.replies : [];
  const quotedId = event.message.quotedMessageId;
  const resetAtMs = state.resetAtMs || 0;
  return isExactLineMessageId_(quotedId) && (quote.reason === 'assistant_message' &&
    quote.sentAtMs <= before && quote.sentAtMs > resetAtMs || replies.some(function(reply) {
      return reply.at <= before && reply.at > resetAtMs && reply.ids.includes(quotedId);
    }));
}

function isLineChatClosingNoise_(text) {
  const compact = text.replace(/[^\p{L}\p{N}]+/gu, '');
  return !compact || /^(?:[wｗ]+|笑死(?:了)?|OP|OK(?:ay|啦|了)?|1|哈+|嗯+|喔+|哦+|好+(?:的|喔|哦|啦|吧|呀|啊)?|收到|了解|(?:好)?先這樣(?:喔|哦|啦|吧)?)$/iu.test(compact);
}

function getLineHotChat_(state, eventAtMs, now) {
  const hot = state && state.hotChat;
  return hot && hot.at <= eventAtMs && hot.at > (state.resetAtMs || 0) && now - hot.at <= CHAT_FOLLOW_UP_WINDOW_MS
    ? hot : null;
}

function hasRecentLineSearchClarification_(state, userId, eventAtMs) {
  if (!userId || !state || !state.searchClarifications) return false;
  const at = state.searchClarifications[userId];
  return Number.isFinite(at) && at <= eventAtMs && at > (state.resetAtMs || 0) &&
    Date.now() - at <= CHAT_FOLLOW_UP_WINDOW_MS;
}

function clearLineSearchClarification_(key, userId, expectedAt) {
  try {
    const result = withDataMutationLock_(function() {
      const state = readLineChatState_(key);
      if (!state) return { status: 'unavailable' };
      if (state.searchClarifications && state.searchClarifications[userId] === expectedAt) {
        delete state.searchClarifications[userId];
        PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(state));
      }
      return { status: 'ok' };
    }, 250);
    return result.status === 'ok';
  } catch (ignore) { return false; }
}

function getLineChatWakeSignals_(event, key, state, text, quote, weeklyNoteRequested) {
  if (!state) return {};
  const now = Date.now();
  const before = Number(event.timestamp) || now;
  const hot = getLineHotChat_(state, before, now);
  const followUpChain = hot ? hot.chain : 0;
  const quotesBot = isLineQuoteOfDeliveredBot_(event, state, quote, before);
  const compact = text.replace(/[^\p{L}\p{N}]+/gu, '');
  const noise = isLineChatClosingNoise_(text);
  const mentions = event.message.mention && event.message.mention.mentionees;
  const otherAction = /^[\/!！＃#]\s*[\p{L}\p{N}_-]/u.test(text) ||
    (Array.isArray(mentions) && mentions.some(function(mention) { return mention && mention.isSelf === false; }));
  const followUp = !!hot && followUpChain < CHAT_MAX_FOLLOW_UP_CHAIN && !noise && !otherAction;
  const signals = { quotesBot: quotesBot, followUp: followUp, followUpChain: followUpChain,
    hot: hot, noise: noise, otherAction: otherAction };
  if (noise || otherAction) return signals;

  const named = /小浣|mega浣|浣熊/i.test(text);
  const weeklyNote = weeklyNoteRequested === true || isWeeklyNoteRequest_(text);
  const work = weeklyNote || isExplicitWebSearchRequest_(text) || isLineUrlResearchRequest_(text, false) ||
    /幫我(?:查|找|讀|看|整理|比對|補|記|列|確認|想)|幫忙(?:查|讀|整理|註記)|查證|收過嗎|聊過嗎|記進本週新聞|麻煩.{0,12}(?:找|查|整理|確認)/.test(text);
  // 省略姓名的短虧句也先看前文，由守門員確認在跟小浣說話。
  const teasing = /^(?:或|也|欸)?(?:太不吵|怎麼(?:還|又)?(?:在)?裝死)[了啦啊欸喔哦呀嘛吧耶]*$/.test(compact);
  const easterEggTerm = teasing || /垃圾|棉花糖|乾脆麵|小熊貓|貍貓|狸貓/.test(text);
  const ambientEligible = ENABLE_CHAT_AMBIENT_BANTER && !named && !easterEggTerm &&
    Array.from(compact).length >= 4 && !shouldUseWebReading(text);
  const canInterject = ENABLE_CHAT_EASTER_EGG && !hot && !work && !quotesBot && (easterEggTerm || ambientEligible);
  const available = canInterject && isChatInterjectionAvailable_(key, now);
  return Object.assign(signals, { named: named, teasing: teasing, work: work, weeklyNote: weeklyNote,
    easterEggAvailable: easterEggTerm && available, ambientBanterAvailable: ambientEligible && available,
    interjectionThrottled: canInterject && !available });
}

function ownsLineAutoReply_(state, leaseId) {
  return !!(state && state.lease && state.lease.id === leaseId && !state.lease.cancelled);
}

function reserveLineAutoReply_(key, snapshot, deadline, eventAtMs, lane, handoffUserId) {
  const minimumMs = lane === 'explicit' ? 1 : 12000;
  if (!snapshot || !key || deadline - Date.now() < minimumMs) return { outcome: 'skipped_budget_or_error' };
  try {
    const reserved = withDataMutationLock_(function() {
      const state = readLineChatState_(key);
      const now = Date.now();
      if (!state || (state.resetId || '') !== (snapshot.resetId || '') || now + minimumMs > deadline ||
          lane !== 'explicit' && eventAtMs <= (state.resetAtMs || 0)) return { outcome: 'skipped_budget_or_error' };
      const handoffStops = Array.isArray(state.handoffStops)
        ? state.handoffStops.filter(function(stop) { return stop && stop.until > now; }) : [];
      if (handoffUserId && handoffStops.some(function(stop) { return stop.userId === handoffUserId; })) {
        return { outcome: 'skipped_reply_handoff_limit' };
      }
      const activeLease = state.lease && !state.lease.cancelled && state.lease.until > now ? state.lease : null;
      const canHandoff = activeLease && handoffUserId && activeLease.userId === handoffUserId &&
        activeLease.lane === lane && !activeLease.sending &&
        eventAtMs > activeLease.eventAtMs && eventAtMs - activeLease.eventAtMs <= CHAT_REPLY_HANDOFF_WINDOW_MS;
      if (activeLease && !canHandoff) return { outcome: 'skipped_lease_busy' };
      if (lane === 'news_url_comment' && !isChatInterjectionAvailable_(key, now)) return { outcome: 'skipped_cooldown' };
      if (lane === 'follow_up') {
        const hot = getLineHotChat_(state, eventAtMs, now);
        if (!hot || !snapshot.hotChat || hot.at !== snapshot.hotChat.at) return { outcome: 'skipped_no_signal' };
        if (hot.chain >= CHAT_MAX_FOLLOW_UP_CHAIN) return { outcome: 'skipped_chain_limit' };
        if (eventAtMs < hot.at + CHAT_FOLLOW_UP_INTERVAL_MS) return { outcome: 'skipped_cooldown' };
      } else if (lane === 'auto' && state.autoAfterMs > now) return { outcome: 'skipped_cooldown' };
      const props = PropertiesService.getScriptProperties();
      if (canHandoff && activeLease.handedOff) {
        // 立即釋放同房資格，只讓這位群友的自然接話暫停一個固定窗口。
        handoffStops.push({ userId: handoffUserId, until: now + CHAT_REPLY_HANDOFF_WINDOW_MS });
        state.handoffStops = handoffStops.slice(-MAX_RECENT_LINE_HANDOFF_STOPS);
        delete state.lease;
        props.setProperty(key, JSON.stringify(state));
        return { outcome: 'skipped_reply_handoff_limit' };
      }
      const id = Utilities.getUuid();
      if (handoffStops.length) state.handoffStops = handoffStops;
      else delete state.handoffStops;
      state.lease = { id: id, until: deadline + LINE_REPLY_TIMEOUT_SECONDS * 1000, lane: lane };
      if (handoffUserId) Object.assign(state.lease, { userId: handoffUserId, eventAtMs: eventAtMs, handedOff: !!canHandoff });
      props.setProperty(key, JSON.stringify(state));
      return { id: id, handedOff: !!canHandoff };
    }, 250);
    return reserved.status === 'busy' ? { outcome: 'skipped_lease_busy' } : reserved;
  } catch (ignore) { return { outcome: 'skipped_budget_or_error' }; }
}

function isDirectLinePlayfulRequest_(text) {
  // 無標點的點名搭配明確短指示也可接話。完整句型排除「小浣吐槽得很好笑」等描述。
  const addressed = /^(?:(?:呼叫|欸)\s*)?(?:小浣|MEGA浣)[，,、：:\s]*([\s\S]+)$/i.exec(String(text || '').trim());
  if (!addressed) return false;
  const request = addressed[1].split(/[\r\n：:。]/, 1)[0].trim();
  let action = request.replace(/^(?:(?:你|請|麻煩|拜託|幫我|幫忙|快點?|先|也|能不能|可不可以)[，,、：:\s]*)+/, '');
  if (/[嗎？?][。！？!?\s]*$/.test(request)) action = action.replace(/^可以\s*/, '');
  action = action.replace(/[啊呀吧啦嘛喔欸嗎。！？!?~～\s]+$/, '').replace(/\s+/g, '');
  return /^(?:來)?吐[槽嘈糟](?:一[下句])?(?:(?:這|那)(?:句|段|件事|個梗)|剛才那句|剛剛那句|我)?(?:一下)?$/.test(action) ||
    /^(?:講|說|來)(?:一?[個則])?冷?笑話(?:給我聽)?$/.test(action) ||
    /^(?:出來(?:面對)?|(?:不要|別)裝死|評評理|怎麼看(?:(?:這|那)(?:句|段|件事|篇))?|怎麼想|覺得呢|有什麼看法|說呢|回我(?:一下)?)$/.test(action);
}

function closeLineHotChat_(context, hot, leaseId) {
  if (!hot || hot.chain >= CHAT_MAX_FOLLOW_UP_CHAIN) return;
  try {
    withDataMutationLock_(function() {
      const key = context.lineChatKey;
      const state = readLineChatState_(key);
      if (!state || !state.hotChat || state.hotChat.at !== hot.at || state.hotChat.chain !== hot.chain ||
          (state.resetId || '') !== (context.lineChatState.resetId || '')) return;
      if (leaseId ? !ownsLineAutoReply_(state, leaseId) : state.lease && !state.lease.cancelled && state.lease.until > Date.now()) return;
      delete state.hotChat;
      PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(state));
    }, 250);
  } catch (ignore) { /* 退場狀態可等熱聊窗到期。 */ }
}

function classifyLineChatWake_(text, signals, ambient, executionContext) {
  const deadline = executionContext.deadlineAtMs;
  const classificationDeadline = Math.min(deadline - 10000, Date.now() + 8000);
  const seconds = Math.floor((classificationDeadline - Date.now()) / 1000);
  if (seconds < 2) return { outcome: 'skipped_budget_or_error' };
  // 另一個 webhook 可能在讀取訊號與取得 lease 之間已送出插話。
  if (signals.ambientBanterAvailable && !isChatInterjectionAvailable_(executionContext.conversationContext.lineChatKey, Date.now())) {
    return { outcome: 'skipped_cooldown' };
  }
  const speaker = createConversationSpeakerMap_();
  const currentSpeaker = speaker(executionContext.conversationContext.currentUserId);
  const previousReply = signals.followUp && ambient.find(function(item) {
    return item.role === 'assistant' && item.confirmed && item.timestampMs === signals.hot.at;
  });
  const recentItems = ambient.slice(-8);
  if (previousReply && !recentItems.includes(previousReply)) {
    recentItems.shift();
    recentItems.unshift(previousReply);
  }
  const recent = recentItems.map(function(item) {
    return { speaker: item.role === 'assistant' ? '小浣' : speaker(item.userId), text: item.text.slice(0, getLineMessageSafeSliceIndex_(item.text, 240)) };
  });
  const result = runAiJsonTask('chat_gatekeeper', JSON.stringify({
    currentSpeaker: currentSpeaker, signals: { named: signals.named, teasing: signals.teasing, followUp: signals.followUp,
      followUpChain: signals.followUpChain, work: signals.work, weeklyNote: signals.weeklyNote,
      easterEggAvailable: signals.easterEggAvailable, ambientBanterAvailable: signals.ambientBanterAvailable }, recent: recent,
    currentMessage: text.slice(0, getLineMessageSafeSliceIndex_(text, 1600))
  }), { executionDeadlineAtMs: classificationDeadline, timeoutCapSeconds: seconds, minimumRequestSeconds: 2, maxModelCalls: 1 });
  if (!result.ok || Date.now() > classificationDeadline) return { outcome: 'skipped_budget_or_error' };
  let decision = result.json;
  const ignored = { outcome: 'gatekeeper_ignore', scored: decision };
  if (!decision || decision.shouldReply !== true || decision.triggerType === 'ignore') return ignored;
  const thirdPerson = /(?:小浣|mega浣)(?:背後)?(?:的|最近)?(?:模型|改用|改成|換成|更新了)|(?:我|我們).{0,10}(?:在)?更新(?:了)?(?:小浣|mega浣)/i.test(text);
  if (thirdPerson && !signals.work && !/(?:小浣|mega浣)[，,\s]*你/i.test(text)) return ignored;
  // 熱聊中的省略姓名虧句即使被判點名，仍走續聊分數與連續回覆上限。
  if (decision.triggerType === 'direct_call' && signals.hot && signals.teasing) {
    decision = Object.assign({}, decision, { triggerType: 'follow_up' });
  }
  if (decision.triggerType === 'direct_call' && (signals.named || signals.teasing) ||
      decision.triggerType === 'follow_up' && signals.followUp && decision.replyScore >= CHAT_WAKE_FOLLOW_UP_SCORE_THRESHOLD ||
      decision.triggerType === 'work_collab' && signals.work ||
      decision.triggerType === 'easter_egg' && (signals.easterEggAvailable || signals.ambientBanterAvailable) &&
        decision.replyScore >= CHAT_WAKE_BASE_SCORE_THRESHOLD && !signals.work && !signals.quotesBot) {
    return { outcome: 'gatekeeper_reply', decision: decision };
  }
  return ignored;
}

function authorizeLineAutoReply_(key, leaseId, deadline, triggerType) {
  try {
    return withDataMutationLock_(function() {
      const now = Date.now();
      const state = readLineChatState_(key);
      if (!ownsLineAutoReply_(state, leaseId) || state.lease.sending || now >= deadline ||
          state.autoAfterMs > now && state.lease.lane === 'auto') return {};
      if (triggerType === 'follow_up' && (!state.hotChat || state.hotChat.chain >= CHAT_MAX_FOLLOW_UP_CHAIN)) return {};
      const props = PropertiesService.getScriptProperties();
      if (triggerType === 'easter_egg' && !ENABLE_CHAT_EASTER_EGG) return {};
      if (triggerType === 'easter_egg' || triggerType === 'news_url_comment') {
        const cooldowns = readChatEasterEggState_();
        if (cooldowns[key] > now) return {};
        Object.keys(cooldowns).forEach(function(name) { if (!(cooldowns[name] > now)) delete cooldowns[name]; });
        // 先保留冷卻時間，LINE 回應遺失時也能維持插話間隔。
        cooldowns[key] = now + CHAT_EASTER_EGG_COOLDOWN_MS + LINE_REPLY_TIMEOUT_SECONDS * 1000;
        const serialized = JSON.stringify(cooldowns);
        if (serialized.length > 8700) return {};
        props.setProperty(CHAT_EASTER_EGG_STATE_PROPERTY, serialized);
      }
      // 與接手共用短鎖。LINE 開始送出後，由這輪保有回覆資格直到交付流程結束。
      if (state.lease.userId) state.lease.sending = true;
      state.autoAfterMs = Math.max(state.autoAfterMs || 0, now + CHAT_AUTO_REPLY_INTERVAL_MS);
      props.setProperty(key, JSON.stringify(state));
      return { allowed: true };
    }, 250).allowed === true;
  } catch (ignore) { return false; }
}

function finishLineAutoReply_(key, leaseId) {
  try {
    withDataMutationLock_(function() {
      const state = readLineChatState_(key);
      if (!state || !state.lease || state.lease.id !== leaseId) return;
      delete state.lease;
      PropertiesService.getScriptProperties().setProperty(key, JSON.stringify(state));
    }, 250);
  } catch (ignore) { /* 遺留的接話資格會到期。 */ }
}

function rememberLineReply_(key, snapshot, event, receipt, startsFollowUp, leaseId, triggerType, searchClarification) {
  if (!key || !snapshot || !receipt.sentAtMs) return;
  const ids = (receipt.messageIds || []).filter(isExactLineMessageId_);
  if (!ids.length && !startsFollowUp && !searchClarification) return;
  try {
    withDataMutationLock_(function() {
      const state = readLineChatState_(key);
      if (!state || (state.resetId || '') !== (snapshot.resetId || '') ||
          Number(event.timestamp) > 0 && Number(event.timestamp) <= (state.resetAtMs || 0) ||
          leaseId && (!state.lease || state.lease.id !== leaseId)) return;
      const userId = event.source && event.source.userId;
      const props = PropertiesService.getScriptProperties();
      if (leaseId && state.lease.lane !== 'explicit') {
        state.autoAfterMs = Math.max(state.autoAfterMs || 0, receipt.sentAtMs + CHAT_AUTO_REPLY_INTERVAL_MS);
      }
      if (startsFollowUp && (!state.hotChat || receipt.sentAtMs >= state.hotChat.at)) {
        state.hotChat = { at: receipt.sentAtMs,
          chain: triggerType === 'follow_up' && state.hotChat ? state.hotChat.chain + 1 : 0 };
      }
      const replies = Array.isArray(state.replies) ? state.replies : [];
      const author = typeof userId === 'string' && userId.length <= 128 ? userId : '';
      replies.unshift({ at: receipt.sentAtMs, userId: startsFollowUp ? author : '', ids: ids });
      state.replies = replies.filter(function(reply) { return reply.at > Date.now() - AMBIENT_CHAT_WINDOW_MS; })
        .sort(function(a, b) { return b.at - a.at; }).slice(0, MAX_RECENT_LINE_REPLIES);
      // 釐清按提問者與時間保留，不受群組最近八筆已送達回覆影響。
      const since = receipt.sentAtMs - CHAT_FOLLOW_UP_WINDOW_MS;
      const clarifications = Object.entries(state.searchClarifications || {}).filter(function(entry) {
        return entry[1] >= since && !(entry[0] === author && (searchClarification || startsFollowUp));
      });
      if (searchClarification && author) clarifications.push([author, receipt.sentAtMs]);
      if (clarifications.length) {
        state.searchClarifications = Object.fromEntries(clarifications.slice(-MAX_ACTIVE_LINE_SEARCH_CLARIFICATIONS));
      } else delete state.searchClarifications;
      props.setProperty(key, JSON.stringify(state));
      if (triggerType === 'easter_egg' || triggerType === 'news_url_comment') {
        const cooldowns = readChatEasterEggState_();
        cooldowns[key] = receipt.sentAtMs + CHAT_EASTER_EGG_COOLDOWN_MS;
        props.setProperty(CHAT_EASTER_EGG_STATE_PROPERTY, JSON.stringify(cooldowns));
      }
    }, 250);
  } catch (ignore) { /* 已確認送出時，輔助狀態失敗不重送。 */ }
}

function getLineShortBanterText_(value) {
  const line = String(value || '').trim().split(/[\r\n\u2028\u2029]/, 1)[0].trim();
  const plain = line.normalize('NFKC');
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u2028-\u202e\u2066-\u2069*#_\x60<>\[\]|]|~~/.test(plain) ||
      /^\s*(?:[-=+]{3,}|[-+]\s|\d+[.)]\s)/m.test(plain) ||
      /https?\s*:|www\.|:\/\/|(?:[a-z0-9-]+\.)+(?:com|org|net|gov|edu|io|tw|ly|co|dev|ai|gg|me)\b/i.test(plain)) return '';
  const sentenceEnd = /[。！？!?]+|\.(?:\s|$)/;
  const firstEnd = sentenceEnd.exec(line);
  let sentence = firstEnd ? line.slice(0, firstEnd.index).trimEnd() : line;
  // 句末標點落在前 10 字時，短起手可連同下一段笑點一起送出。
  if (firstEnd && sentence && firstEnd[0][0] !== '.' && Array.from(sentence).length < 10) {
    const next = line.slice(firstEnd.index + firstEnd[0].length).split(sentenceEnd, 1)[0];
    if (!isLineChatClosingNoise_(next)) sentence = (sentence + firstEnd[0][0] + next).trimEnd();
  }
  const clipped = sentence.slice(0, getLineMessageSafeSliceIndex_(sentence, 100));
  return /[\p{L}\p{N}]/u.test(clipped) ? clipped : '';
}

function logLineChatWakeStatus_(outcome, scored, chain) {
  const type = scored && scored.triggerType;
  const score = scored && scored.replyScore;
  console.log('CHAT_WAKE_STATUS ' + JSON.stringify({ outcome: outcome,
    triggerType: ['direct_call', 'follow_up', 'work_collab', 'easter_egg', 'ignore'].includes(type) ? type : null,
    score: Number.isInteger(score) && score >= 0 && score <= 10 ? score : null,
    followUpChain: Number.isInteger(chain) && chain >= 0 && chain <= CHAT_MAX_FOLLOW_UP_CHAIN ? chain : 0 }));
}
