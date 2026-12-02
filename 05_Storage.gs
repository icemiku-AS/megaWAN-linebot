// ======================================================
// 05_Storage.gs
// 用途：Storage／Shared foundation：Spreadsheet 入口、表頭建立與共用資料讀寫。
//
// 職責與協作：
// 1. 供 setup、對話、新聞、話題與背景任務存取既有 Sheets，並提供共用 header helpers。
// 2. 管理資料存取、格式化與共用 PendingReplies 交付；LINE 排版交給 02_LineCommands.gs。
//
// 維護注意：
// 1. Sheet 名稱、headers、欄位順序與 Script Property 名稱皆為部署相容性邊界。
// 2. 查詢與資料寫入須維持 conversationId 隔離；不得以整理名義跨聊天室刪除或重建資料。
// 3. ensure helpers 可能建表或補欄；internal tools 必須使用不帶此副作用的只讀路徑。
// ======================================================

// ======================================================
// Script Properties 與 Spreadsheet 入口
// ======================================================

function getRequiredScriptProperty_(propertyName) {
  const value = PropertiesService
    .getScriptProperties()
    .getProperty(propertyName);

  if (!value) {
    throw new Error('Missing ' + propertyName + ' in Script Properties');
  }

  return value;
}

function getSpreadsheet_() {
  return SpreadsheetApp.openById(getRequiredScriptProperty_('SPREADSHEET_ID'));
}

// ======================================================
// Sheet 表頭與欄位工具
// ======================================================

function ensureSheetWithHeaders_(sheetName, headers) {
  const ss = getSpreadsheet_();
  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  const currentLastColumn = Math.max(sheet.getLastColumn(), 1);
  const firstRow = sheet.getRange(1, 1, 1, currentLastColumn).getValues()[0];

  const hasHeader = firstRow.some(function(value) {
    return String(value || '').trim() !== '';
  });

  if (!hasHeader) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  // 相容舊版：
  // 如果舊 Sheet 已經有表頭，只補上缺少的新欄位，不重排舊欄位。
  const existingHeaders = firstRow.map(function(value) {
    return String(value || '').trim();
  });

  let nextColumn = existingHeaders.length + 1;

  headers.forEach(function(header) {
    if (existingHeaders.indexOf(header) === -1) {
      sheet.getRange(1, nextColumn).setValue(header);
      existingHeaders.push(header);
      nextColumn++;
    }
  });

  sheet.setFrozenRows(1);

  return sheet;
}

function getHeaderMap_(sheet) {
  const lastColumn = sheet.getLastColumn();

  if (lastColumn <= 0) {
    return {};
  }

  const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0];
  const map = {};

  headers.forEach(function(header, index) {
    const key = String(header || '').trim();

    if (key) {
      map[key] = index + 1;
    }
  });

  return map;
}

function getRowValueByHeader_(row, headerMap, headerName) {
  const columnIndex = headerMap[headerName];

  if (!columnIndex) {
    return '';
  }

  return row[columnIndex - 1];
}

function setCellByHeader_(sheet, rowNumber, headerMap, headerName, value) {
  const columnIndex = headerMap[headerName];

  if (!columnIndex) {
    return;
  }

  sheet.getRange(rowNumber, columnIndex).setValue(value);
}

// NewsInbox 與 WeeklySummary 共用表頭對位；只讀自己的欄位值，保留 0 / false / 空字串。
// 未知欄位寫空白，不重排表頭；各資料表的欄位驗證與預設值仍由 caller 負責。
function appendRowByHeaders_(sheet, valuesByHeader) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const row = headers.map(function(header) {
    const key = String(header || '').trim();
    return Object.prototype.hasOwnProperty.call(valuesByHeader, key)
      ? valuesByHeader[key]
      : '';
  });
  sheet.appendRow(row);
}

// Queue 讀取不補表／補欄；TaskId 必須唯一，避免刪列或人工改表後寫錯任務。
function readQueueTaskData_(sheet) {
  try {
    if (!sheet || sheet.getLastColumn() < 1) throw createAiValidationError_('Queue sheet is missing.', false);
    const names = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const headers = Object.create(null);
    names.forEach(function(value, index) {
      const name = String(value || '').trim();
      if (name && headers[name]) throw createAiValidationError_('Duplicate queue header.', false);
      if (name) headers[name] = index + 1;
    });
    if (['TaskId', 'ConversationId', 'Status', 'StartedAt'].some(function(name) { return !headers[name]; })) {
      throw createAiValidationError_('Queue identity headers are missing.', false);
    }
    const count = Math.max(0, sheet.getLastRow() - 1);
    const rows = count ? sheet.getRange(2, 1, count, sheet.getLastColumn()).getValues() : [];
    const idCounts = Object.create(null);
    rows.forEach(function(row) {
      const id = getRowValueByHeader_(row, headers, 'TaskId');
      if (typeof id === 'string' && id.trim()) idCounts[id] = (idCounts[id] || 0) + 1;
    });
    return { sheet: sheet, headers: headers, rows: rows, idCounts: idCounts };
  } catch (error) {
    if (error && error.errorType) throw error;
    const failure = createAiValidationError_('Queue read failed.', true);
    failure.errorReason = 'tool_read_failed';
    throw failure;
  }
}

function findCurrentQueueTask_(data, task) {
  if (!task || typeof task.taskId !== 'string' || !task.taskId.trim() ||
      typeof task.conversationId !== 'string' || !task.conversationId ||
      !Number.isFinite(task.startedAtMs) || task.startedAtMs <= 0) {
    throw createAiValidationError_('Queue task identity is invalid.', false);
  }
  if (!data.idCounts[task.taskId]) return null;
  if (data.idCounts[task.taskId] !== 1) throw createAiValidationError_('Queue task ID is ambiguous.', false);
  const index = data.rows.findIndex(function(row) { return getRowValueByHeader_(row, data.headers, 'TaskId') === task.taskId; });
  const row = data.rows[index];
  if (getRowValueByHeader_(row, data.headers, 'ConversationId') !== task.conversationId ||
      getRowValueByHeader_(row, data.headers, 'Status') !== 'processing' ||
      ['done', 'failed', 'pending'].includes(getRowValueByHeader_(row, data.headers, 'WorkPhase')) ||
      new Date(getRowValueByHeader_(row, data.headers, 'StartedAt')).getTime() !== task.startedAtMs) return null;
  return { sheet: data.sheet, headers: data.headers, rowNumber: index + 2 };
}

// null updates 是處理前檢查；提交時先 flush 輸出與欄位，最後才變更 Status。
function withQueueTaskResult_(sheetName, task, updates, writeOutputs) {
  let result;
  try {
    result = withDataMutationLock_(function() {
      const current = findCurrentQueueTask_(readQueueTaskData_(getSpreadsheet_().getSheetByName(sheetName)), task);
      if (!current) return { status: 'cancelled' };
      if (!updates) return { status: 'ready' };
      const fields = Object.keys(updates);
      if (!current.headers.WorkPhase || !['done', 'failed', 'pending'].includes(updates.Status) ||
          fields.some(function(name) { return !current.headers[name]; })) {
        throw createAiValidationError_('Queue result headers or status are invalid.', false);
      }
      try {
        fields.filter(function(name) { return name !== 'Status'; }).forEach(function(name) {
          setCellByHeader_(current.sheet, current.rowNumber, current.headers, name, updates[name]);
        });
        // 先落盤結果欄及提交意圖，下一輪才有依據核對跨表輸出或補交待回覆。
        setCellByHeader_(current.sheet, current.rowNumber, current.headers, 'WorkPhase', updates.Status);
        SpreadsheetApp.flush();
        if (writeOutputs) writeOutputs();
        SpreadsheetApp.flush();
        setCellByHeader_(current.sheet, current.rowNumber, current.headers, 'Status', updates.Status);
        return { status: 'committed' };
      } finally { SpreadsheetApp.flush(); }
    }, updates ? 5000 : 1000);
  } catch (error) {
    result = { status: 'failed', errorCode: normalizeAiErrorReason_(error && error.errorReason) ||
      normalizeAiErrorType_(error && error.errorType) };
  }
  if (result.status === 'busy') result.errorCode = 'local_time_budget';
  if (updates || result.status !== 'ready') console.log('QUEUE_TASK_STATUS ' + JSON.stringify({
    queue: sheetName, status: result.status, errorCode: result.errorCode || ''
  }));
  return result;
}

// ======================================================
// 各資料表初始化
// ======================================================

function ensureLogSheet_() {
  const headers = [
    'Timestamp',
    'ConversationId',
    'SourceType',
    'UserId',
    'GroupId',
    'RoomId',
    'Role',
    'Mode',
    'MessageId',
    'Text',
    'QuotedMessageId',
    'QuoteStatus'
  ];

  return ensureSheetWithHeaders_(SHEET_NAME, headers);
}

function ensureWeeklySummarySheet_(includeArchiveHeaders) {
  const headers = [
    'ArchivedAt',
    'ConversationId',
    'SourceType',
    'UserId',
    'GroupId',
    'RoomId',
    'TopicTitle',
    'Keywords',
    'Summary',
    'ReusableAngles',
    'FollowUpQuestions',
    'RawMessageCount',
    'ArchiveType',
    'PeriodStart',
    'PeriodEnd',
    'SourceItemCount'
  ];

  // 固定週期欄位只由維護者執行 setup 時追加，普通讀寫不代替啟用程序。
  return ensureSheetWithHeaders_(WEEKLY_SUMMARY_SHEET_NAME,
    includeArchiveHeaders === true ? headers.concat(NEWS_ARCHIVE_EXTRA_HEADERS) : headers);
}

function appendWeeklySummaryRow_(item) {
  const sheet = ensureWeeklySummarySheet_();
  const archivedAt = item.archivedAt || new Date();
  const sourceItemCount = Number(item.sourceItemCount || item.rawMessageCount || 0);

  const valuesByHeader = {
    ArchivedAt: archivedAt,
    ConversationId: item.conversationId || '',
    SourceType: item.sourceType || '',
    UserId: item.userId || '',
    GroupId: item.groupId || '',
    RoomId: item.roomId || '',
    TopicTitle: truncateForSheet(item.topicTitle || ''),
    Keywords: truncateForSheet(item.keywords || ''),
    Summary: truncateForSheet(item.summary || ''),
    ReusableAngles: truncateForSheet(item.reusableAngles || ''),
    FollowUpQuestions: truncateForSheet(item.followUpQuestions || ''),
    RawMessageCount: Number(item.rawMessageCount || sourceItemCount || 0),
    ArchiveType: WEEKLY_ARCHIVE_TYPE_NEWS,
    PeriodStart: item.periodStart || '',
    PeriodEnd: item.periodEnd || '',
    SourceItemCount: sourceItemCount,
    ArchiveKey: item.archiveKey || '',
    PeriodStartAt: item.periodStartAt || '',
    PeriodEndAt: item.periodEndAt || '',
    ArchiveOrigin: item.archiveOrigin || ''
  };

  // 新列一律是新聞封存；既有 topic 列沿用原類型。
  // 這裡依實際表頭寫入，讓既有 Sheet 只追加新欄位，不需要重排或 migration。
  appendRowByHeaders_(sheet, valuesByHeader);
}

function ensurePendingRepliesSheet_() {
  const headers = [
    'PendingId',
    'CreatedAt',
    'ConversationId',
    'SourceType',
    'UserId',
    'GroupId',
    'RoomId',
    'ReplyText',
    'Status',
    'DeliveredAt',
    'ReplyMode'
  ];

  return ensureSheetWithHeaders_(PENDING_REPLIES_SHEET_NAME, headers);
}

// ======================================================
// PendingReplies 交付機制
// ======================================================

function createPendingReplyFromTask(taskRowData, replyText, replyMode) {
  const sheet = ensurePendingRepliesSheet_();

  const pendingId = taskRowData.taskId ? 'queue_notice_' + taskRowData.taskId : createSimpleId('pending');
  const now = new Date();

  appendRowByHeaders_(sheet, {
    PendingId: pendingId, CreatedAt: now, ConversationId: taskRowData.conversationId || '',
    SourceType: taskRowData.sourceType || '', UserId: taskRowData.userId || '',
    GroupId: taskRowData.groupId || '', RoomId: taskRowData.roomId || '',
    ReplyText: truncateForSheet(replyText || ''), Status: 'pending', DeliveredAt: '',
    ReplyMode: replyMode || taskRowData.taskType || ''
  });

  return pendingId;
}

/**
 * Pending Reply 的 at-least-not-lost 交付邊界：在同一把 ScriptLock 內讀取、送 LINE、成功後刪除。
 * LINE 非 2xx／exception 時 replyToLine() 會拋錯，row 因此保留；若送達後程序在刪除前中斷，
 * 下次可能重送一次，但不會先刪後遺失。ponytail: 全域鎖涵蓋 Sheet／callback 與 10 秒 transport cap；
 * 若併發量需要改善，再設計可恢復的同聊天室 claim，不能只把 HTTP 移出鎖造成正常路徑重送。
 */
function deliverPendingReply_(conversationId, replyToken, buildDeliveryText, receipt) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    if (receipt) receipt.busy = true;
    return null;
  }

  try {
    const sheet = ensurePendingRepliesSheet_();
    const pendingReply = findPendingReply_(sheet, conversationId);
    if (!pendingReply) return null;
    if (pendingReply.pendingId.startsWith('queue_notice_')) {
      try {
        finishStagedNewsFailures_(conversationId, pendingReply.pendingId.slice('queue_notice_'.length));
      } catch (ignore) {
        // 無法結清時保留通知，下次再交付；本次 reply token 留給目前的要求。
        console.warn('PENDING_NEWS_RECONCILE_DEFERRED');
        return null;
      }
    }

    const deliveryText = typeof buildDeliveryText === 'function'
      ? buildDeliveryText(pendingReply)
      : getBotTextPendingDelivery_(pendingReply.text, false, pendingReply.replyMode);

    replyToLine(replyToken, deliveryText, true, '', receipt);
    // 只有 Reply API 確認 2xx 才 consume；刪除失敗會保留 row，符合 at-least-not-lost。
    deletePendingReplyById_(sheet, pendingReply.pendingId, conversationId);
    SpreadsheetApp.flush();

    return {
      text: String(deliveryText || ''),
      replyMode: pendingReply.replyMode
    };
  } finally {
    lock.releaseLock();
  }
}

function findPendingReply_(sheet, conversationId) {
  const headerMap = getHeaderMap_(sheet);
  const lastRow = sheet.getLastRow();

  if (lastRow <= 1) {
    return null;
  }

  const values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();

  // 從上往下找最早完成的 pending reply
  for (let i = 0; i < values.length; i++) {
    const row = values[i];

    const rowConversationId = getRowValueByHeader_(row, headerMap, 'ConversationId');
    const replyText = getRowValueByHeader_(row, headerMap, 'ReplyText');
    const status = getRowValueByHeader_(row, headerMap, 'Status');
    if (rowConversationId === conversationId && status === 'pending' && replyText) {
      // 舊表可能 K 無標題、L 才是 ReplyMode；只認得已知的舊收件通知。
      const legacyMode = !Object.values(headerMap).includes(11) &&
        (isNewsUrlFailureReplyMode_(row[10]) || row[10] === 'news_url_intake') ? row[10] : '';
      return {
        pendingId: String(getRowValueByHeader_(row, headerMap, 'PendingId') || ''),
        text: String(replyText || ''),
        replyMode: String(getRowValueByHeader_(row, headerMap, 'ReplyMode') || legacyMode)
      };
    }
  }

  return null;
}

function deletePendingReplyById_(sheet, pendingId, conversationId) {
  const headerMap = getHeaderMap_(sheet);
  const lastRow = sheet.getLastRow();
  if (!pendingId || lastRow <= 1) throw new Error('Pending Reply acknowledge failed.');

  const values = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  for (let i = 0; i < values.length; i++) {
    if (getRowValueByHeader_(values[i], headerMap, 'ConversationId') === conversationId &&
        getRowValueByHeader_(values[i], headerMap, 'Status') === 'pending' &&
        String(getRowValueByHeader_(values[i], headerMap, 'PendingId') || '') === pendingId) {
      sheet.deleteRow(i + 2);
      return;
    }
  }

  // LINE 可能已送達；找不到原 row 時不可刪除其他列，保留 at-least-once 的保守邊界。
  throw new Error('Pending Reply acknowledge failed.');
}

// v1.14.1 compatibility：舊名稱不再刪除資料，避免外部診斷誤用時重現 delete-before-send。
// 正式 runtime 一律使用 deliverPendingReply_() 完成交付與 acknowledge。
function getAndDeletePendingReply(conversationId) {
  return findPendingReply_(ensurePendingRepliesSheet_(), conversationId);
}

// ======================================================
// ConversationLog 寫入
// ======================================================

function logMessageToSheet(data) {
  try {
    const event = data.event || {};
    const source = event.source || {};
    const message = event.message || {};

    const sheet = ensureLogSheet_();

    const sent = data.role === 'assistant' && data.receipt && data.receipt.sentAtMs > 0;
    const timestamp = new Date(sent ? data.receipt.sentAtMs : (event.timestamp || Date.now()));

    const isText = message.type === 'text' && data.mode !== 'image_input' && data.mode !== 'image_semantic';
    const quote = data.role === 'user' && isText ? data.textQuote : null;
    const quoteStatus = sent ? 'line_sent' : quote && TEXT_QUOTE_STATUSES.indexOf(quote.status) >= 0 ? quote.status : '';
    const messageId = sent ? (data.receipt.messageIds || [])[0] : isText ? message.id : '';
    // 前置單引號是 Sheets 的 literal escape，不是 ID 本體；getValues() 仍讀到精確字串。
    // 舊 assistant 列只有觸發訊息 ID；只有 line_sent 表示 LINE 確認的出站紀錄。
    appendRowByHeaders_(sheet, {
      Timestamp: timestamp, ConversationId: data.conversationId || '', SourceType: source.type || '',
      UserId: source.userId || '', GroupId: source.groupId || '', RoomId: source.roomId || '',
      Role: data.role || '', Mode: data.mode || '',
      MessageId: isExactLineMessageId_(messageId) ? "'" + messageId : '',
      Text: truncateForSheet(data.text || ''),
      QuotedMessageId: quoteStatus === 'text_found' && isExactLineMessageId_(quote.messageId) ? "'" + quote.messageId : '',
      QuoteStatus: quoteStatus
    });

  } catch (error) {
    console.error('logMessageToSheet error');
  }
}

function logAssistantReplyToSheet(event, conversationId, text, mode, receipt) {
  logMessageToSheet({
    event: event,
    conversationId: conversationId,
    role: 'assistant',
    text: text,
    mode: mode || 'reply',
    receipt: receipt
  });
}

// 引用只在本次 execution 保有一份有限 Sheet snapshot，絕不進 CacheService 或永久媒體索引。
const TEXT_QUOTE_STATUSES = ['none', 'text_found', 'not_found', 'failed', 'unsupported'];
const TEXT_QUOTE_MAX_SCAN_ROWS = 500;
const TEXT_QUOTE_MAX_CHARS = 2000;
const TEXT_QUOTE_MAX_CONTEXT_CHARS = 6000;

function isExactLineMessageId_(value) {
  return typeof value === 'string' && /^\d{1,64}$/.test(value);
}

/** 惰性、只讀；同一次 current quote、上游一層與 history references 共用，不重設 webhook deadline。 */
function createTextQuoteLookup_(conversationId, executionContext, beforeTimestampMs) {
  let records = null;
  let failure = '';
  const lookup = function(messageId, maxChars) {
    if (!isExactLineMessageId_(messageId)) return { status: 'failed', reason: 'invalid_id' };
    const deadline = Number(executionContext && executionContext.deadlineAtMs) || Infinity;
    if (Date.now() + 8000 >= deadline) return { status: 'failed', reason: 'deadline' };
    if (failure) return { status: 'failed', reason: failure };
    try {
      if (!records) {
        const startedAt = Date.now();
        if (!/^(user|group|room):[^\s:]+$/.test(String(conversationId || '')) || /:(?:undefined|null)$/.test(conversationId)) {
          throw new Error('invalid scope');
        }
        const sheet = getSpreadsheet_().getSheetByName(SHEET_NAME);
        if (!sheet) throw new Error('missing sheet');
        const headers = Object.create(null);
        sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].forEach(function(value, index) {
          const key = String(value || '').trim();
          if (key && headers[key]) throw new Error('duplicate schema');
          if (key) headers[key] = index + 1;
        });
        if (['ConversationId', 'Timestamp', 'Role', 'Mode', 'MessageId', 'Text'].some(function(key) { return !headers[key]; })) {
          throw new Error('missing schema');
        }
        const count = Math.min(Math.max(0, sheet.getLastRow() - 1), TEXT_QUOTE_MAX_SCAN_ROWS);
        const rows = count ? sheet.getRange(sheet.getLastRow() - count + 1, 1, count, sheet.getLastColumn()).getValues() : [];
        records = rows.filter(function(row) {
          return getRowValueByHeader_(row, headers, 'ConversationId') === conversationId;
        }).map(function(row) {
          const item = {};
          ['Timestamp', 'Role', 'Mode', 'MessageId', 'Text', 'UserId', 'QuotedMessageId', 'QuoteStatus'].forEach(function(key) {
            item[key] = getRowValueByHeader_(row, headers, key);
          });
          return item;
        });
        // GAS 讀取不能中途取消；超過軟上限則丟棄結果，不能把逾時說成沒找到。
        if (Date.now() - startedAt > 2000 || Date.now() + 8000 >= deadline) {
          failure = 'deadline'; records = null;
          return { status: 'failed', reason: failure };
        }
      }
      const matches = records.filter(function(row) {
        return row.Role === 'user' && row.MessageId === messageId && row.Mode !== 'image_input' && row.Mode !== 'image_semantic';
      });
      if (!matches.length) {
        const sent = records.find(function(row) {
          return row.Role === 'assistant' && row.QuoteStatus === 'line_sent' && row.MessageId === messageId;
        });
        const sentAtMs = sent && new Date(sent.Timestamp).getTime();
        if (sentAtMs > 0 && sentAtMs <= (Number(beforeTimestampMs) || Date.now())) {
          // Sheet 保留完整回答，但 ID 只代表第一個 bubble，不能當逐字引用原文。
          return { status: 'unsupported', reason: 'assistant_message', messageId: messageId, sentAtMs: sentAtMs };
        }
        return { status: records.some(function(row) { return row.Role === 'user' && row.MessageId === messageId; })
          ? 'unsupported' : 'not_found', limitedWindow: true };
      }
      const row = matches[0];
      const time = new Date(row.Timestamp).getTime();
      if (row.Timestamp === '' || row.Timestamp === null || typeof row.Timestamp === 'boolean' || !isFinite(time) ||
          time > (Number(beforeTimestampMs) || Date.now()) || typeof row.Text !== 'string' || !row.Text.trim() ||
          matches.some(function(other) {
            return new Date(other.Timestamp).getTime() !== time || ['UserId', 'Text', 'Mode', 'QuotedMessageId', 'QuoteStatus'].some(function(key) { return other[key] !== row[key]; });
          })) return { status: 'failed', reason: 'ambiguous_or_invalid_record' };
      const limit = Math.min(TEXT_QUOTE_MAX_CHARS, Math.max(1, Number(maxChars) || TEXT_QUOTE_MAX_CHARS));
      const text = redactAiMediaText_(row.Text);
      return { status: 'text_found', messageId: messageId, userId: typeof row.UserId === 'string' ? row.UserId : '',
        text: text.slice(0, limit), truncated: text.length > limit,
        quoteStatus: TEXT_QUOTE_STATUSES.indexOf(row.QuoteStatus) >= 0 ? row.QuoteStatus : 'unknown',
        quotedMessageId: row.QuoteStatus === 'text_found' && isExactLineMessageId_(row.QuotedMessageId) ? row.QuotedMessageId : '' };
    } catch (ignore) {
      failure = 'read_or_schema'; records = null;
      return { status: 'failed', reason: failure };
    }
  };
  // 前文可沿用本次已讀的同房尾端快照，仍各自套用時間與角色條件。
  lookup.scopedRows = function(scope) { return scope === conversationId ? records : null; };
  return lookup;
}

/** 有界、只讀的近期前文。依 LINE 事件時間取樣，不能把 Sheet 列序當事件順序。 */
function getRecentAmbientConversationContext_(conversationId, options) {
  const opts = options || {};
  const before = Number(opts.beforeTimestampMs) || Date.now();
  const resetAt = Number(opts.resetAtMs) || 0;
  const deadline = Number(opts.deadlineAtMs) || Infinity;
  if (!isValidLineConversationId_(conversationId) || before <= resetAt || Date.now() + 1000 >= deadline) return [];

  const started = Date.now();
  try {
    const sharedRows = opts.quoteLookup && typeof opts.quoteLookup.scopedRows === 'function' ? opts.quoteLookup.scopedRows(conversationId) : null;
    const rows = sharedRows || readAmbientConversationRows_(conversationId);
    if (Date.now() - started > 2000 || Date.now() + 1000 >= deadline) return [];
    const candidates = [];
    rows.slice().reverse().forEach(function(row) {
      const role = row.Role;
      const mode = String(row.Mode || '');
      const rawTime = row.Timestamp;
      const timestampMs = new Date(rawTime).getTime();
      const id = row.MessageId;
      const rawText = row.Text;
      if (!rawTime || !Number.isFinite(timestampMs) || timestampMs < before - AMBIENT_CHAT_WINDOW_MS ||
          timestampMs >= before || timestampMs <= resetAt || (id && id === opts.excludeMessageId) || typeof rawText !== 'string') return;
      const text = redactAiMediaText_(rawText).trim();
      if (!isAmbientConversationText_(role, mode, text)) return;
      const userId = row.UserId;
      const confirmed = role === 'assistant' && row.QuoteStatus === 'line_sent';
      candidates.push({ role: role, text: text.slice(0, getLineMessageSafeSliceIndex_(text, 800)), timestampMs: timestampMs,
        userId: role === 'user' && typeof userId === 'string' && userId.length <= 128 ? userId : '',
        messageId: isExactLineMessageId_(id) ? id : '', confirmed: confirmed });
    });
    // 同毫秒以穩定列序處理，其餘一律使用事件時間。
    candidates.sort(function(a, b) { return b.timestampMs - a.timestampMs; });
    const selected = [];
    const seen = new Set();
    let chars = 2;
    for (const item of candidates) {
      const identity = item.messageId && [item.role, item.userId, item.messageId].join(':');
      if (identity && seen.has(identity)) continue;
      const extra = JSON.stringify(item).length + 1;
      if (chars + extra > AMBIENT_CHAT_MAX_CHARS) continue;
      selected.push(item);
      chars += extra;
      if (identity) seen.add(identity);
      if (selected.length >= AMBIENT_CHAT_MAX_MESSAGES) break;
    }
    return selected.reverse();
  } catch (ignore) { return []; }
}

function readAmbientConversationRows_(conversationId) {
  const sheet = getSpreadsheet_().getSheetByName(SHEET_NAME);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  const headers = getHeaderMap_(sheet);
  if (lastRow <= 1 || ['ConversationId', 'Timestamp', 'Role', 'Mode', 'Text'].some(function(name) { return !headers[name]; })) return [];
  const count = Math.min(lastRow - 1, AMBIENT_CHAT_MAX_SCAN_ROWS);
  return sheet.getRange(lastRow - count + 1, 1, count, sheet.getLastColumn()).getValues().filter(function(row) {
    return getRowValueByHeader_(row, headers, 'ConversationId') === conversationId;
  }).map(function(row) {
    const item = {};
    ['Role', 'Mode', 'Timestamp', 'MessageId', 'Text', 'UserId', 'QuoteStatus'].forEach(function(name) {
      item[name] = getRowValueByHeader_(row, headers, name);
    });
    return item;
  });
}

function isAmbientConversationText_(role, mode, text) {
  if (!text) return false;
  if (role === 'assistant') return !isNewsUrlFailureReplyMode_(mode) &&
    !/^(?:help|version(?:_history)?|reset|cleanup_.*|weekly_news|archive_weekly_news|news_status_report|pending_reply_delivery|news_url_intake|web_search_cancel|member_memory|.*_error)$/.test(mode);
  if (role !== 'user' || mode === 'image_input' || mode === 'image_semantic') return false;
  const command = text.replace(/^#小浣\s*/, '');
  return (mode === 'assistant_command' || !/_command$/.test(mode)) &&
    !/^(?:#?(?:help|reset|版本(?:紀錄)?)\b|#?(?:清空紀錄|清空新聞|清空封存|清空待回覆|封存本週新聞|新聞補充|狀態回報)|#本週新聞|本週新聞(?:$|\s+(?:精簡|詳細|診斷|高潛力|分類))|#?版本(?:紀錄)?\s*$)/i.test(command);
}

// ======================================================
// 最近資料讀取
// ======================================================

function getRecentConversationText(conversationId, limit, includeAssistant, speakerForUser) {
  const items = getRecentConversationItems(conversationId, limit, includeAssistant);
  return formatConversationItemsText_(items, speakerForUser);
}

function formatConversationItemsText_(items, speakerForUser) {
  const speaker = speakerForUser || createConversationSpeakerMap_();
  const refs = Object.create(null);
  items.forEach(function(item, index) {
    if (item.role === 'user' && item.mode !== 'image_input' && item.mode !== 'image_semantic' && isExactLineMessageId_(item.messageId)) {
      refs[item.messageId] = Object.prototype.hasOwnProperty.call(refs, item.messageId) ? '' : 'S' + (index + 1);
    }
  });
  return items.map(function(item, index) {
    const speakerName = item.role === 'assistant' ? '小浣' : speaker(item.userId);
    return (index + 1) + '. ' + JSON.stringify({ speaker: speakerName, speakerIdentityKnown: speakerName !== '未知作者',
      role: item.role, mode: item.mode, sourceRef: item.role === 'user' && isExactLineMessageId_(item.messageId) ? refs[item.messageId] || '' : '',
      quoteStatus: TEXT_QUOTE_STATUSES.indexOf(item.quoteStatus) >= 0 ? item.quoteStatus : 'unknown',
      quotedSourceRef: item.quoteStatus === 'text_found' ? (isExactLineMessageId_(item.quotedMessageId) && refs[item.quotedMessageId]) || '本次素材未包含可信引用原文' : '', text: item.text });
  }).join('\n');
}

function getRecentConversationItems(conversationId, limit, includeAssistant) {
  const sheet = ensureLogSheet_();
  const lastRow = sheet.getLastRow();

  if (lastRow <= 1) {
    return [];
  }

  const lastCol = sheet.getLastColumn();
  const headers = getHeaderMap_(sheet);

  // 為了效能，最多往回讀最近 500 列
  const readRows = Math.min(lastRow - 1, 500);
  const startRow = lastRow - readRows + 1;

  const values = sheet
    .getRange(startRow, 1, readRows, lastCol)
    .getValues();

  const matched = [];

  for (let i = values.length - 1; i >= 0; i--) {
    const row = values[i];

    const rowConversationId = getRowValueByHeader_(row, headers, 'ConversationId');
    const role = getRowValueByHeader_(row, headers, 'Role');
    const mode = getRowValueByHeader_(row, headers, 'Mode');
    const text = getRowValueByHeader_(row, headers, 'Text');

    if (rowConversationId !== conversationId) {
      continue;
    }

    if (!text) {
      continue;
    }

    // 圖片 placeholder 是系統產生的佔位文字；封存／話題讀取不當成使用者發言。
    if (role === 'user' && mode === 'image_input') {
      continue;
    }

    if (!includeAssistant && role !== 'user') {
      continue;
    }

    if (includeAssistant && role !== 'user' && role !== 'assistant') {
      continue;
    }

    // 避免把純系統指令大量納入封存摘要。
    // 但保留 #記錄，因為它通常是使用者刻意標記的重要內容。
    const textString = String(text);
    const isCommand = textString.startsWith('#');
    const isImportantNote = textString.startsWith('#記錄');

    if (isCommand && !isImportantNote) {
      continue;
    }

    matched.push({
      role: role,
      mode: mode,
      userId: getRowValueByHeader_(row, headers, 'UserId'),
      messageId: role === 'user' ? getRowValueByHeader_(row, headers, 'MessageId') : '',
      quotedMessageId: role === 'user' ? getRowValueByHeader_(row, headers, 'QuotedMessageId') : '',
      quoteStatus: getRowValueByHeader_(row, headers, 'QuoteStatus'),
      text: textString
    });

    if (matched.length >= limit) {
      break;
    }
  }

  matched.reverse();

  return matched;
}

// 週編輯台專用 reader。
// 舊的 getRecentConversationItems() 維持「最近 N 筆、最多掃 500 列」語意；
// 本函式改用表頭與真正七天 cutoff，並從 Sheet 尾端分批有限向前掃描。
function isWeeklyEditorialConversationModeAllowed_(mode) {
  const normalizedMode = String(mode || '').trim().toLowerCase();
  return normalizedMode === 'input' || normalizedMode === 'news_inbox_url_message' || normalizedMode === 'assistant_command';
}

function getRecentWeeklyEditorialConversationItems_(conversationId, days, maxScanRows) {
  const sheet = getSpreadsheet_().getSheetByName(SHEET_NAME);
  if (!sheet) throw createAiValidationError_('Weekly editorial ConversationLog is missing.', false);
  const lastRow = sheet.getLastRow();

  const headerMap = getHeaderMap_(sheet);
  const requiredHeaders = ['Timestamp', 'ConversationId', 'Role', 'Mode', 'UserId', 'Text'];
  requiredHeaders.forEach(function(header) {
    if (!headerMap[header]) {
      throw new Error('ConversationLog 缺少必要欄位：' + header);
    }
  });
  if (lastRow <= 1) return [];

  const safeDays = Math.max(1, Number(days) || DEFAULT_WEEKLY_NEWS_DAYS);
  const nowTime = Date.now();
  const cutoffTime = nowTime - safeDays * 24 * 60 * 60 * 1000;
  const requestedScanRows = Math.min(
    MAX_WEEKLY_EDITORIAL_CONVERSATION_SCAN_ROWS,
    Math.max(1, Number(maxScanRows) || MAX_WEEKLY_EDITORIAL_CONVERSATION_SCAN_ROWS)
  );
  const scanRowLimit = Math.min(lastRow - 1, requestedScanRows);
  const batchSize = Math.max(1, Number(WEEKLY_EDITORIAL_CONVERSATION_SCAN_BATCH_SIZE) || 500);
  const lastColumn = sheet.getLastColumn();
  const matched = [];
  let cursorRow = lastRow;
  let scannedRows = 0;

  while (cursorRow > 1 && scannedRows < scanRowLimit) {
    const rowCount = Math.min(batchSize, cursorRow - 1, scanRowLimit - scannedRows);
    const startRow = cursorRow - rowCount + 1;
    const values = sheet.getRange(startRow, 1, rowCount, lastColumn).getValues();

    for (let i = values.length - 1; i >= 0; i--) {
      const row = values[i];
      const sheetRowNumber = startRow + i;
      const rawTimestamp = getRowValueByHeader_(row, headerMap, 'Timestamp');
      const timestampTime = rawTimestamp instanceof Date
        ? rawTimestamp.getTime()
        : new Date(rawTimestamp).getTime();

      if (!isFinite(timestampTime)) {
        console.warn('Weekly editorial ConversationLog timestamp invalid at row ' + sheetRowNumber);
        continue;
      }

      if (timestampTime < cutoffTime || timestampTime > nowTime) continue;

      const rowConversationId = String(getRowValueByHeader_(row, headerMap, 'ConversationId') || '');
      const role = String(getRowValueByHeader_(row, headerMap, 'Role') || '').trim().toLowerCase();
      const mode = String(getRowValueByHeader_(row, headerMap, 'Mode') || '');
      const text = String(getRowValueByHeader_(row, headerMap, 'Text') || '').trim();

      if (rowConversationId !== String(conversationId || '') ||
          role !== 'user' ||
          !isWeeklyEditorialConversationModeAllowed_(mode) ||
          !text) {
        continue;
      }

      matched.push({
        timestamp: new Date(timestampTime),
        userId: String(getRowValueByHeader_(row, headerMap, 'UserId') || ''),
        messageId: getRowValueByHeader_(row, headerMap, 'MessageId'),
        quotedMessageId: getRowValueByHeader_(row, headerMap, 'QuotedMessageId'),
        quoteStatus: getRowValueByHeader_(row, headerMap, 'QuoteStatus'),
        mode: mode,
        text: text,
        rowNumber: sheetRowNumber
      });
    }

    scannedRows += rowCount;
    cursorRow = startRow - 1;

  }

  return matched.sort(function(a, b) {
    return a.timestamp.getTime() - b.timestamp.getTime() || a.rowNumber - b.rowNumber;
  }).map(function(item) {
    return {
      timestamp: item.timestamp,
      userId: item.userId,
      messageId: item.messageId, quotedMessageId: item.quotedMessageId, quoteStatus: item.quoteStatus,
      mode: item.mode,
      text: item.text
    };
  });
}

function getRecentWeeklySummaryText(conversationId, limit, archiveType, readOnly) {
  try {
    // internal tools 不可用 ensure：缺表時不建表，既有一般 caller 保持相容。
    const sheet = readOnly ? getSpreadsheet_().getSheetByName(WEEKLY_SUMMARY_SHEET_NAME) : ensureWeeklySummarySheet_();
    if (!sheet) return '';
    const lastRow = sheet.getLastRow();

    if (lastRow <= 1) {
      return '';
    }

    const lastCol = sheet.getLastColumn();
    const headerMap = getHeaderMap_(sheet);

    if (readOnly && ['ConversationId', 'Summary'].some(function(key) {
      return !Object.prototype.hasOwnProperty.call(headerMap, key);
    })) throw createAiToolError_('ai_tool_data_unavailable');

    // 最多往回讀最近 100 筆 WeeklySummary
    const readRows = Math.min(lastRow - 1, 100);
    const startRow = lastRow - readRows + 1;

    const values = sheet
      .getRange(startRow, 1, readRows, lastCol)
      .getValues();

    const matched = [];

    for (let i = values.length - 1; i >= 0; i--) {
      const row = values[i];

      const rowConversationId = getRowValueByHeader_(row, headerMap, 'ConversationId');
      const rowArchiveType = getRowValueByHeader_(row, headerMap, 'ArchiveType') || WEEKLY_ARCHIVE_TYPE_TOPIC;
      const topicTitle = getRowValueByHeader_(row, headerMap, 'TopicTitle');
      const keywords = getRowValueByHeader_(row, headerMap, 'Keywords');
      const summary = getRowValueByHeader_(row, headerMap, 'Summary');
      const reusableAngles = getRowValueByHeader_(row, headerMap, 'ReusableAngles');
      const followUpQuestions = getRowValueByHeader_(row, headerMap, 'FollowUpQuestions');
      const periodStart = getRowValueByHeader_(row, headerMap, 'PeriodStart');
      const periodEnd = getRowValueByHeader_(row, headerMap, 'PeriodEnd');
      const periodStartAt = getRowValueByHeader_(row, headerMap, 'PeriodStartAt');
      const periodEndAt = getRowValueByHeader_(row, headerMap, 'PeriodEndAt');
      const sourceItemCount = getRowValueByHeader_(row, headerMap, 'SourceItemCount') ||
        getRowValueByHeader_(row, headerMap, 'RawMessageCount');

      if (rowConversationId !== conversationId) {
        continue;
      }

      if (archiveType && rowArchiveType !== archiveType) {
        continue;
      }

      if (!summary) {
        continue;
      }

      matched.push({
        topicTitle: topicTitle,
        keywords: keywords,
        summary: summary,
        reusableAngles: reusableAngles,
        followUpQuestions: followUpQuestions,
        archiveType: rowArchiveType,
        periodStart: periodStart,
        periodEnd: periodEnd,
        periodStartAt: periodStartAt,
        periodEndAt: periodEndAt,
        sourceItemCount: sourceItemCount
      });

      if (matched.length >= limit) {
        break;
      }
    }

    matched.reverse();

    return matched.map(function(item, index) {
      const preciseStart = new Date(item.periodStartAt).getTime();
      const preciseEnd = new Date(item.periodEndAt).getTime();
      const hasPrecisePeriod = !!item.periodStartAt && !!item.periodEndAt &&
        isFinite(preciseStart) && isFinite(preciseEnd) && preciseStart < preciseEnd;
      return [
        '【封存記憶 ' + (index + 1) + '】',
        '類型：' + getWeeklyArchiveTypeLabel_(item.archiveType),
        hasPrecisePeriod
          ? '期間：' + formatNewsArchiveTime_(preciseStart) + '（含） ～ ' +
            formatNewsArchiveTime_(preciseEnd) + '（不含，台灣時間）'
          : item.periodStart || item.periodEnd ? '期間：' + (item.periodStart || '未記錄') + ' ～ ' + (item.periodEnd || '未記錄') : '',
        item.sourceItemCount ? '來源筆數：' + item.sourceItemCount : '',
        '主題：' + item.topicTitle,
        '關鍵字：' + item.keywords,
        '摘要：' + item.summary,
        '可重用切角：' + item.reusableAngles,
        '後續問題：' + item.followUpQuestions
      ].filter(function(line) { return line !== ''; }).join('\n');
    }).join('\n\n');

  } catch (error) {
    if (readOnly) throw createAiToolError_('ai_tool_data_unavailable');
    console.error('getRecentWeeklySummaryText error:', error);
    return '';
  }
}

function getWeeklyArchiveTypeLabel_(archiveType) {
  if (archiveType === WEEKLY_ARCHIVE_TYPE_NEWS) return '新聞封存';
  return '話題封存';
}

// ======================================================
// 資料刪除與 Sheet 安全工具
// ======================================================

function deleteConversationLogs(conversationId) {
  return deleteRowsByConversationIdFromSheet_(ensureLogSheet_(), conversationId);
}

function truncateForSheet(text) {
  const safeText = String(text || '');
  return safeText.slice(0, 30000);
}
