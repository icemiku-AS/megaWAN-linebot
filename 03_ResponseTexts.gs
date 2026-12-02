// ======================================================
// 03_ResponseTexts.gs
// 用途：Response content：固定回覆、執行時版本資訊與近期版本紀錄。
//
// 職責與協作：
// 1. 集中不經過 LLM 的文字與簡單格式化，供 LINE、Reader、新聞及資料管理流程使用。
// 2. 維持小浣一致的回覆語氣；AI system prompt 由 12_Prompts.gs 管理。
//
// 維護注意：
// 1. BOT_CURRENT_VERSION 與日期須和 CURRENT_VERSION.md 一致；完整版本沿革保留在 99_changelog.md。
// 2. BOT_VERSION_HISTORY_LIMIT 控制 LINE 顯示筆數，不能將完整 changelog 直接輸出。
// 3. 展示文案調整不得改變 Sheet 原始資料、指令語意或錯誤處理契約。
// ======================================================

const BOT_CURRENT_VERSION = 'v2.2.7';
const BOT_CURRENT_VERSION_DATE = '2026-12-02';
const BOT_VERSION_HISTORY_LIMIT = 6;

const BOT_VERSION_HISTORY = [
  {
    version: BOT_CURRENT_VERSION,
    date: BOT_CURRENT_VERSION_DATE,
    summary: '週報顯示本群稱呼，搜尋補問可直接回關鍵字。',
    changes: [
      '週報指令優先回覆；背景新聞失敗會另外說明。',
      '修正舊表待回覆欄位，加入新聞佇列逾時恢復與分階段診斷。'
    ]
  },
  {
    version: 'v2.2.6 Group Search & Quote Edition',
    date: '2026-12-01',
    summary: '群組可以直接點名請小浣查資料。當句和引用都無法確定主題時，小浣會先問清楚。',
    changes: [
      '支援「小浣查一下」和「小浣這件事幫我查一下」等口語交辦。',
      '處理跨逗號的「不用上網」，並區分外部討論與群內紀錄。'
    ]
  },
  {
    version: 'v2.2.5 Group Chat Reply Handoff Edition',
    date: '2026-11-27',
    summary: '群友在小浣準備接話時補了一句，小浣會重新看這段對話再決定要不要回。',
    changes: [
      '群組自然接話尚未送出時，同一人 15 秒內符合接話條件的補話可接手一次。',
      '新訊息沿用自己的回覆資格重新判斷，舊草稿作廢。接手後再補話時，聊天室可以處理其他回覆，原作者的自然接話暫停 15 秒。'
    ]
  },
  {
    version: 'v2.2.4 Trailblazer Banter, News Commentary & Deeper Context Edition',
    date: '2026-11-24',
    summary: '小浣更容易接住群聊的梗，貼新聞時還可能聽到一句點評。',
    changes: [
      '一般群聊去掉標點與空白後滿 4 字即可讓守門員判斷。主動插話採 5 分、熱聊續接採 4 分，主動插話每房冷卻 2 分鐘。',
      '群組網址先收件。符合條件時，從單篇公開網址補讀標題或摘要並回一句點評，再開啟 90 秒熱聊。',
      '近期前文擴至 4 小時、最多 30 則及 6,000 字元。守門員最多參考 8 則。',
      '閒聊用開拓者式的無厘頭口吻。短句保留「真的假的？」後的笑點，查資料和看圖仍依證據回答。'
    ]
  },
  {
    version: 'v2.2.3 Heartflow, Member Memory & Daily Life Edition',
    date: '2026-11-23',
    summary: '小浣更容易接住明確點名和群友續聊，也能記住你在這個聊天室設定的稱呼與筆記。',
    changes: [
      '明確點名和引用已送達的小浣回覆可直通。熱聊可跨群友續接，最多兩輪；主動插話按語境評分並保留冷卻。',
      '可以說「以後叫我小美」或「幫我記住我不吃香菜」。用 #我的記憶 查看，或用 #忘記我 清除自己在這個聊天室的設定。',
      '小浣有按台灣日期準備的角色小日常。主回覆送達後才用剩餘預算生成，聊到日常時自然帶入。',
      '自然喚醒記錄安全的判斷原因與分數，便於排查漏回或過度接話。'
    ]
  },
  {
    version: 'v2.1.1 Context, Persona & Natural Wake-up Edition',
    date: '2026-11-23',
    summary: '小浣更容易接到自然點名和玩笑，也會在純閒聊有梗可接時偶爾插一句。',
    changes: [
      '「小浣吐嘈啊！」「小浣出來面對」這類明確點名可直接交辦。輕鬆虧小浣時，也能看前文接話。',
      '符合條件的純閒聊，每房每兩分鐘最多判斷一次。遇到有梗的話題，小浣可探頭回一句。',
      '彩蛋與閒聊插話共用每房 30 分鐘冷卻。判斷後保持安靜時，只推進兩分鐘探測間隔。'
    ]
  },
  {
    version: 'v2.1.0 Context, Persona & Natural Wake-up Edition',
    date: '2026-11-23',
    summary: '小浣能接上同聊天室的前文、判斷何時接話，並把群友明確交辦的事件留給週報。',
    changes: [
      '群組與私訊會帶入近期對話。LINE 原生 @ 和訊息中任意位置的 #小浣 可直接呼叫，群組自然接話有守門員與限頻。',
      '明確交辦的事件可存成「本週手動註記」。純註記直接回執，#清空新聞 確認會一併清除。',
      '週報可以在沒有新聞網址時整理有效註記和群組話題，週編輯台可在開頭加一句小浣點評。',
      '聊天與看圖的語氣更像熟悉的群友，研究仍按證據回答。主動彩蛋在同聊天室有六小時冷卻。'
    ]
  },
  {
    version: 'v2.0.0 Gemini Architecture Edition',
    date: '2026-11-22',
    summary: '聊天、圖片研究與新聞工作改用 Gemini，依任務配置模型與配額，保留週三新聞封存。',
    changes: [
      '一般使用與明確 Google 搜尋分流；按配額與剩餘時間在 Hydrogen、3.8 Flash、3.5 Flash-Lite 間選擇。',
      '聊天等待模型時釋放共用鎖。清除記憶後，舊回覆仍可交付，但不會寫回短期記憶。',
      '新聞收件與封存依配額延後；移除舊快讀與話題指令，保留歷史分頁與待回覆。'
    ]
  },
  {
    version: 'v1.17.0 Weekly News Archive Edition',
    date: '2026-10-20',
    summary: '新聞按週三中午固定期間封存，手動與自動共用防重與失敗補跑；週編輯台保留群組話題。',
    changes: [
      '指定聊天室啟用後，按台灣時間週三中午切週，封存最早尚未完成的到期週期。',
      '期間識別碼防止手動與自動重複封存；失敗每日補跑，需處理的錯誤會保留狀態。',
      '長訊息不再優先刪群組話題；對話讀取失敗、整理失敗與沒有可提煉話題分開提示。',
      '入庫與清理共用短鎖；快取保留話題採納／拒絕筆數，完整段落可提早分段。',
      '需維護者在 GAS 備份、補欄、設定聊天室及安裝觸發器；未設定時維持原手動封存。'
    ]
  },
  {
    version: 'v1.16.2 Reply Diagnostics & Personality Edition',
    date: '2026-10-02',
    summary: '錯誤回覆帶明確原因與診斷碼，正常聊天更有變化與趣味。',
    changes: [
      '區分連線未取得回應、API／搜尋工具錯誤、協議格式與本機執行時間不足。',
      '聊天、圖片研究、封存與網址整理保留診斷碼；未知原因明確標示，不猜成網路故障。',
      '依話題接梗、換句型、補有用例子；嚴肅問題與機器格式仍維持清楚可靠。',
      '沿用現有模型、搜尋次數、時間預算與資料表，不新增設定或模型呼叫。'
    ]
  },
  {
    version: 'v1.16.1 Text Quote & Persona Edition',
    date: '2026-09-29',
    summary: '理解使用者文字引用與說話者，讓小浣自然聊天、嚴謹查資料。',
    changes: [
      '同聊天室精確查找引用原文，短期脈絡區分說話者；群組未觸發時只記錄允許的文字關係。',
      '引用是資料，操作依當前要求；保留圖片引用，未解析或媒體目標 ID 不持久化。',
      '節目背景與專用 task 分開，聊天不固定推銷節目；正式新聞、週編輯台與節目功能保留。',
      'ConversationLog 補 QuotedMessageId／QuoteStatus；DeepSeek、HIGH 與主要預算不變。'
    ]
  },
  {
    version: 'v1.16.0 Provider Architecture Foundation',
    date: '2026-09-26',
    summary: '整理 AI provider 邊界，補強能力驗證、secret 與成本 metadata。',
    changes: [
      '由 registry 註冊 adapter 與 model reasoning policy；Search、工具續接與圖片協議留在各 provider。',
      '先驗證能力與期限再讀 API key，失敗時保留安全的用量與呼叫統計。',
      'DeepSeek Flash 仍是唯一 active provider，Gemini 仍 dormant；GPT-6 Luna / OpenAI 尚未接入。'
    ]
  },
  {
    version: 'v1.15.4 Context & Semantic Memory Edition',
    date: '2026-09-23',
    summary: '把圖片理解存成可搜尋的短文字脈絡，並減少不必要的長期記憶載入。',
    changes: [
      '已分析圖片共用同一次 Vision 產生 AI-derived 語意；群組貼圖仍不回覆，限頻時才作短摘要。',
      '搜尋對話可區分使用者文字與圖片衍生脈絡；#清空紀錄一起清除，#封存本週話題仍只看使用者文字。',
      '一般聊天按問題載入週封存脈絡，保留必要證據；一般 Reader 不再因正文提及錯誤頁字樣而誤判。'
    ]
  },
  {
    version: 'v1.15.3 Reader False Positive Hotfix',
    date: '2026-09-22',
    summary: '修正正常 PTT 文章提及 Cloudflare 等文字時被誤判為錯誤頁。',
    changes: [
      'PTT 結構驗證成功後，只檢查清理後正文是否非空，不再套用一般 Reader 關鍵字判斷。',
      '保留空正文、未知頁面、over18、網址安全、一次 Jina fallback 與原執行期限。',
      '無新增 AI 呼叫、憑證、資料表或 Trigger；一般 Reader detector 改善延後。'
    ]
  },
  {
    version: 'v1.15.2 PTT Reader Resilience Hotfix',
    date: '2026-09-22',
    summary: '修正 PTT 文章網址轉址與正文辨識，加入有界 Reader fallback。',
    changes: [
      'Classic PTT 文章先正規化為 HTTPS，再直接讀取並驗證文章結構。',
      '符合條件的讀取失敗最多使用一次既有 Jina fallback，共用原執行期限。',
      '年齡確認、存取受限、找不到文章與未知頁面分開處理，不把短正文推定為刪文。',
      '不新增 AI 呼叫、憑證、資料表或 Trigger；部署後仍需 GAS / LINE 驗證。'
    ]
  },
  {
    version: 'v1.15.1 Mixed Tool Continuation Hotfix',
    date: '2026-09-16',
    summary: '修正網路搜尋與聊天室工具同時使用時，搜尋結果尚未回傳就提前失敗的問題。',
    changes: [
      '允許搜尋在聊天室工具回覆後完成，圖片交叉研究共用相同修正。',
      '圖片依問題開啟相關工具，首輪不再為未發生的工具續接預扣時間。',
      '明確要求的聊天室資料會實際只讀查詢，新增過去使用者對話查找。',
      '只有實際完成搜尋才算成功，來源維持獨立顯示。',
      '工具仍最多一次續接；圖片逾時、搜尋未完成與服務異常分開提示。'
    ]
  },
  {
    version: 'v1.15.0 Unified Research & Capability Edition',
    date: '2026-09-15',
    summary: '統一能力路由、JSON Schema、聊天室只讀工具與圖片交叉研究。',
    changes: [
      '一般聊天可查近期新聞、人工重點、週記憶與公開網址；工具只讀、不修改資料。',
      '引用圖片後可要求查證最新資訊，回答與最多三個來源分開顯示。',
      '六個 JSON task 使用結構化輸出，既有業務驗證與 fallback 保留。',
      '工具最多一次續接，沿用 webhook deadline、圖片隱私與 DeepSeek；Gemini 保持 dormant。'
    ]
  },
  {
    version: 'v1.14.4 Search Transport Correction Hotfix',
    date: '2026-09-13',
    summary: '依 production capability probe，將一般聊天 Search 改走可實際執行 server-side Search 的 DeepSeek Anthropic Messages。',
    changes: [
      'general_chat 使用 DeepSeek Anthropic-compatible Messages；普通問題維持 auto，明確「幫我查」仍強制 web_search。',
      '沿用 DEEPSEEK_API_KEY、deepseek-flash、HIGH 與 4,800 token budget；每次最多三次 server Web Search。',
      '只有成對的 server_tool_use／web_search_tool_result 才算搜尋成功；來源仍驗證、去重並最多顯示三筆。',
      '其他 12 個 AI task、Natural Vision、SSRF、Pending Reply、Sheet、Trigger 與 dependency contract 不變。'
    ]
  },
  {
    version: 'v1.14.3 Search Reliability Hotfix',
    date: '2026-09-13',
    summary: '補強明確搜尋自然句型，並阻止未執行的 provider tool protocol 洩漏到 LINE 或 memory。',
    changes: [
      '「幫我查」、「請幫我查」、「麻煩幫我查」等明確要求會可靠強制 Web Search；單純最近、今天、現在仍由 auto 判斷。',
      '只有正式 web_search_call 才算搜尋成功；output_text 若夾帶 DSML／tool invocation markup 會 fail closed。',
      'provider internal protocol 不會進 LINE、ConversationLog、短期 memory、PendingReplies 或 console 原文。',
      'Search architecture、Natural Vision、SSRF、Pending Reply、其他 12 個 AI task、Sheet 與 Trigger contract 均不變。'
    ]
  },
  {
    version: 'v1.14.2 Natural Search & Vision Edition',
    date: '2026-09-12',
    summary: '一般聊天可自動或依明確要求使用 Web Search；引用圖片自然提問與安全修正同步完成。',
    changes: [
      '私訊回覆圖片可直接提問；群組回覆圖片並用 #小浣 觸發即可，不再要求「看圖」關鍵字。',
      '舊 #小浣 看圖 完整相容；沒有 quotedMessageId 不猜上一張圖，群組普通回覆圖片仍保持靜默。',
      '拒絕 URL userinfo、IPv6 與非 canonical numeric authority，直接 UrlFetch 不跟隨未驗證 redirect。',
      'Pending Reply 改為 LINE Reply 成功後才刪除；傳送失敗保留供下次再交付。',
      '一般聊天改走 Responses Web Search：普通問題由模型 auto 判斷，明確搜尋要求會強制執行並依正式 metadata 顯示最多三個來源。'
    ]
  },
  {
    version: 'v1.14.1 Codebase Simplification Edition',
    date: '2026-09-11',
    summary: '共用表頭寫入與 Reader helper，清理不可達分支及重複資料組裝；既有功能行為不變。',
    changes: [
      'NewsInbox / WeeklySummary 共用表頭對位寫入；同步與背景新聞直接沿用已驗證的分析欄位。',
      '共用 hostname 與 HTTP status 解析，移除重複 X status 判斷；PTT 重用已轉換正文。',
      '移除弱分類不可達條件、週編輯台未使用的內部索引、Queue task 複製與重複 memory 修剪。',
      '週編輯台沿用新聞潛力 normalizer；保留全部既有函式簽名、compatibility wrappers 與 Trigger。',
      '仍有 21 個 runtime 檔案；DeepSeek Flash + HIGH、圖片、Sheet schema、Script Properties 與產品流程不變。'
    ]
  },
  {
    version: 'v1.14.0 DeepSeek Flash Multimodal Edition',
    date: '2026-09-10',
    summary: '正式使用 deepseek-flash，所有 AI task 統一 HIGH thinking，新增 LINE 圖片理解。',
    changes: [
      'model registry 改為 deepseek_flash，2026-09-10 對應 DeepSeek V4.1 Flash。',
      '所有正式 task 明確設定 thinking enabled / high；依任務補足 reasoning 與最終輸出 token 預算。',
      '私訊直接傳圖；群組回覆圖片並輸入 #小浣 看圖，可附問題，平常貼圖保持靜默。',
      '單張 JPEG/PNG 上限 4 MiB；圖片不永久保存，記憶只留文字，逾時請重新傳送。',
      '保留 webhook deadline、網址 Queue fallback、Sheet schema 與既有 Trigger；Gemini 仍不啟用。'
    ]
  },
  {
    version: 'v1.13.2 X Post Weekly Display Edition',
    date: '2026-08-12',
    summary: '改善 #本週新聞 的 X / Twitter 貼文顯示，以既有 Brief 產生可讀的展示標題，並避免 synthetic X title 造成診斷模式假重複。',
    changes: [
      '真正的 X / Twitter status 在週新聞 presentation 優先顯示 X｜Brief；Brief 缺失時才依有效 StoryKey、raw Title 與既有標題 fallback 回退。',
      '一般新聞維持原始 Title；NewsInbox 的 raw Title、Brief、Outline 與 StoryKey 都不回寫、不改 contract。',
      '#本週新聞 診斷以完整 URL context 排除 X synthetic Title 假重複，同 URL 重複仍照常回報。',
      '不修改 Sheet schema、Reader contract、AI Prompt/schema/profile/provider/model、排序、封存或新聞問答。',
      'Weekly Editorial success、fallback 與 cache hit 共用本地 Display Title；WEEKLY_EDITORIAL_CACHE_VERSION 維持 v1.13.0。'
    ]
  },
  {
    version: 'v1.13.1 Source Layout & File Ordering Edition',
    date: '2026-08-07',
    summary: '將 20 個 GAS runtime 檔依穩定領域區段排序，並把 DeepSeek／Gemini adapter 檔名改為 Provider；runtime 行為不變。',
    changes: [
      '完成 17 個純檔名 rename，保留區段空號供未來拆檔與擴充。',
      'AI adapters 更名為 15_DeepSeekProvider.gs 與 16_GeminiProvider.gs，函式名稱與 provider contract 不變。',
      '同步 20 個檔頭、現行跨檔註解、README、CURRENT_VERSION、AGENTS 與 changelog。',
      '數字前綴只供人類與 AI 導航，不是 GAS runtime load order。',
      '不修改 Prompt、AI route/profile/model、Reader/Queue、Sheet schema、Trigger、LINE 指令或回覆格式。'
    ]
  },
  {
    version: 'v1.13.0 AI Routing & Project Architecture Edition',
    date: '2026-08-06',
    summary: '建立 task-based AiService/AiProfiles，讓 DeepSeek V4 Flash 接管正常 AI runtime，Gemini 保留為預設不啟用的 dormant provider。',
    changes: [
      '所有 AI task 明確設定 provider、model、execution profile、thinking、reasoning effort、輸出模式與 token/timeout。',
      'NewsInbox 分析、#懶人包 與 Jina 失敗後的 raw HTML extraction 改由 DeepSeek V4 Flash 執行。',
      '統一 normalized response、usage metadata、finish reason、JSON 基礎檢查與 typed error；Queue 依 retryable metadata 判斷。',
      '保留 Gemini provider 與 compatibility wrapper，但正常 runtime 不讀 GEMINI_API_KEY，也不自動 fallback。',
      '不修改 Sheet schema、Trigger、LINE 指令或既有回覆格式；週編輯台 cache version 更新為 v1.13.0。'
    ]
  },
  {
    version: 'v1.12.5 Weekly Editorial Digest Edition',
    date: '2026-07-26',
    summary: '#本週新聞新增週編輯台，整合群組話題與真正的多篇焦點故事線；模型失敗時依分類安全回退。',
    changes: [
      '#本週新聞 與 #本週新聞 精簡 以一次 DeepSeek JSON 呼叫完成新聞聚類與群組話題提煉。',
      '至少兩篇才成立焦點故事線；StoryKey 僅作候選提示，網址、排序、完整性與 LINE 排版由 GAS 控制。',
      '高潛力、分類、詳細與診斷不啟用週編輯台；詳細不顯示 StoryKey，診斷仍保留。',
      '新增七天 ConversationLog reader、保守 validator、分類 fallback、完整新聞 block 容量控制與 10 分鐘快取。',
      '本版不修改 Sheet schema、Trigger、Script Properties、Reader Layer 或新聞入庫核心。'
    ]
  },
  {
    version: 'v1.12.4 Weekly News Compact & Story Grouping Edition',
    date: '2026-07-07',
    summary: '#本週新聞 預設改為按故事線精簡整理，NewsInbox 追加 StoryKey，長回覆會自動分段避免被硬裁切。',
    changes: [
      '#本週新聞 與 #本週新聞 精簡 預設按 StoryKey / 故事線聚合；#本週新聞 詳細 才展開完整大綱、切角、節目潛力與分類資訊。',
      'LINE Reply API 長回覆會拆成最多 5 則 text message，同一則仍保留單次 reply API call。',
      'NewsInbox 最右側追加 StoryKey，Gemini 新聞分析 prompt / schema 會產生 storyKey；舊資料缺欄時會用 SpecialTopic、實體、標題或網址 fallback。',
      '#本週新聞 診斷 新增 StoryKey 空白、同 URL 重複、標題正規化重複、同故事線跨分類與分類 / 故事線疑似不一致提示。',
      '本版不修改 Reader Layer、WebTaskQueue、#懶人包、網址版 #節目話題分析 或 NewsUrlQueue 基本背景收件架構。'
    ]
  },
  {
    version: 'v1.12.3 News QA Edition',
    date: '2026-06-24',
    summary: '新增 #新聞問答，讓小浣可根據最近 7 天 NewsInbox 回答素材問題；同時移除低頻的 24 小時新聞檢視，並讓精簡與診斷模式保留完整原文網址。',
    changes: [
      '新增 #新聞問答 <問題>，可搭配高潛力與分類篩選，回答時必須附完整原文網址。',
      '#本週新聞 精簡 與 #本週新聞 診斷 的來源改回完整 URL，方便直接點回原文。',
      '移除 #本週新聞 24小時 與 #本週新聞 24小時 診斷 的支援與文件說明。',
      '本版不修改 Reader Layer、NewsInbox schema、WeeklySummary schema、群組貼網址靜默收件流程或外部 reader 服務。'
    ]
  },
  {
    version: 'v1.12.2 News Classification Audit Edition',
    date: '2026-06-24',
    summary: '強化 NewsInbox 分類稽核，讓 #本週新聞 精簡模式更像分類掃描，並新增診斷檢視協助抓出疑似錯分素材。',
    changes: [
      'NewsInbox 新增 SpecialTopic、CategoryReason、CategoryConfidence、MatchedEntities 與 ClassificationWarning 欄位，保留主要分類以外的主角與稽核線索。',
      '自動分類不再把馬斯克 / 川普當主要分類；相關人物改放 SpecialTopic，並在關鍵字不支撐時寫入分類警告。',
      '#本週新聞 精簡 改為按分類分組，只列標題與來源網域；#本週新聞 診斷 可檢查待分類、低信心與特殊主題疑似誤判素材。',
      '#封存本週新聞 會把 SpecialTopic / MatchedEntities 納入週報索引素材；本版不新增 #新聞問答，保留到 v1.12.3。'
    ]
  },
  {
    version: 'v1.12.1 Weekly News Query & Help Focus Edition',
    date: '2026-06-18',
    summary: '強化 #本週新聞 的常用檢視模式，調整新聞封存為週報索引取向，並讓 #help 聚焦核心新聞工作流。',
    changes: [
      '#本週新聞 支援預設 7 天、高潛力、詳細、精簡、24 小時與指定分類檢視。',
      '#封存本週新聞 的 prompt 改為週報索引取向，優先保留代表性事件、人物、公司、平台、政策、作品名稱與主要脈絡。',
      '#help 只顯示核心功能，較少用的詳細檢視、懶人包、節目話題分析、統整話題、畫重點與話題封存移到 #help 進階。',
      '本版不修改 Reader Layer、NewsInbox schema、WeeklySummary schema、群組貼網址靜默收件流程或外部 reader 服務。'
    ]
  },
  {
    version: 'v1.12.0 Silent URL Status & News Archive Edition',
    date: '2026-06-17',
    summary: '群組貼網址改為靜默背景收件，新增新聞狀態回報與新聞封存記憶，並簡化 #本週新聞 顯示。',
    changes: [
      '群組非 trigger 訊息內含網址時，不再回覆 Brief，改靜默寫入 NewsUrlQueue 背景整理。',
      '網址不支援、入隊失敗或背景讀取失敗時，改透過 PendingReplies 延後回報。',
      '新增 #狀態回報，統計最近 7 天網址收件、NewsInbox 入庫、NewsUrlQueue 佇列與失敗狀態。',
      '新增 #封存本週新聞，將最近 7 天 NewsInbox 摘要寫入 WeeklySummary，並以 ArchiveType=news 區分新聞記憶。',
      '#封存本週話題 改為只讀 ConversationLog；#本週新聞 移除節目潛力顯示，並可參考過去新聞封存脈絡。'
    ]
  },
  {
    version: 'v1.11.2 Brief Range Hotfix',
    date: '2026-06-16',
    summary: '調整直接網址 Brief 長度策略：改以 30～50 字為目標區間，短內容可更短，程式端不再正常硬裁。',
    changes: [
      'Gemini Brief prompt 從 20 字內改為 30～50 字自然短簡介，避免回覆太像標題。',
      'X / Twitter 貼文、公告或單句消息等短內容可自然少於 30 字，不硬湊字數。',
      '程式端只保留 120 字防爆上限，避免模型失控輸出；正常超過目標區間不再被硬切成半句。',
      '本版不修改 NewsInbox schema、Outline、Reader Layer、WebTaskQueue 或 LINE router。'
    ]
  },
  {
    version: 'v1.11.1 Compact News Brief Edition',
    date: '2026-06-15',
    summary: '直接貼網址改回覆 20 字內簡介，完整 100～200 字 Outline 保存至 NewsInbox 並提供 #統整話題使用。',
    changes: [
      'Gemini 維持一次呼叫，同時產生 20 字內 Brief、100～200 字 Outline、分類、切角與節目潛力。',
      '直接貼單一網址只回覆短 Brief；#本週新聞也使用短 Brief，不再顯示切角。',
      'NewsInbox 最右側新增 Outline 欄位，#統整話題會讀取近期完整 Outline，舊資料缺少時退回 Brief。',
      '本版不修改 Reader Layer、WebTaskQueue、LINE router 或外部服務。'
    ]
  },
  {
    version: 'v1.11.0 Direct URL Summary Edition',
    date: '2026-06-14',
    summary: '直接貼單一網址時，同步回覆 100～200 字內容大綱，並在同一次 Gemini 呼叫完成 NewsInbox 分類。',
    changes: [
      '單一直接網址會先透過 Reader Layer 取得正文，再由 Gemini 一次產生大綱、分類、簡介、切角與節目潛力。',
      '同步成功後直接寫入 NewsInbox 並回覆大綱，不再等待 NewsUrlQueue 或 PendingReplies。',
      '多網址、Reader 過慢、同步分析失敗或結果不足時，會退回既有 NewsUrlQueue 背景處理。',
      '本版不修改 #本週新聞、#懶人包、#節目話題分析、Reader 路由或 Google Sheet schema。'
    ]
  },
  {
    version: 'v1.10.10 Version History Maintenance Edition',
    date: '2026-06-14',
    summary: '優化 #版本 與 #版本紀錄 的固定文字，並限制版本紀錄只顯示最近 6 筆。',
    changes: [
      '更新小浣目前版本文字與內建版本摘要。',
      '#版本紀錄 改為只顯示最近 6 筆，避免回覆隨版本增加而過長。',
      '保留完整歷史以 GitHub 的 99_changelog.md 為準的提醒。',
      '本版不修改 Reader Layer、NewsInbox、WebTaskQueue、Sheet schema 或 LINE webhook 主流程。'
    ]
  },
  {
    version: 'v1.10.9 Social Reader Edition',
    date: '2026-06-14',
    summary: '新增社群網址 reader 分流：X / Twitter status 走 FxTwitter API，Facebook / Threads / fb.watch 先走 Jina Reader。',
    changes: [
      'X / Twitter 單篇 /status/{id} 貼文會由 FxTwitter API 轉成 Reader Layer 統一文字格式。',
      'Facebook、fb.watch、Threads.com、Threads.net 不再被 NewsUrlQueue 入隊前攔截。',
      '直接貼網址、#懶人包、#節目話題分析 都沿用原本下游流程。',
      '本版不導入 ByCrawl / Apify，不修改 Sheet schema，不重構 NewsInbox。'
    ]
  },
  {
    version: 'v1.10.8 Manual News Supplement Parse Hotfix',
    date: '2026-06-08',
    summary: '修正 #新聞補充 的 JSON parser 命名錯誤，避免人工補充每次靜默掉進 fallback。',
    changes: [
      '將 13_NewsInbox.gs 的 parseManualNewsSupplement_() 從不存在的 parseLooseJson() 改回 parseJsonObjectLoose()。',
      '#新聞補充 現在會真正使用 DeepSeek 解析出的分類、簡介、切角與節目潛力。',
      '保留 fallback 防守：若 DeepSeek 回傳非 JSON 或 API 失敗，仍會用使用者原文建立人工補充素材。',
      '本版不修改 NewsUrlQueue、Reader Layer、Gemini 自動分類、DeepSeek 主聊天流程，也不導入 Apify / ByCrawl。'
    ]
  },
  {
    version: 'v1.10.7 NewsInbox Queue Hotfix',
    date: '2026-06-08',
    summary: '修正 X / Facebook / Threads 直接貼網址時被放進 NewsUrlQueue 重試，以及 failed 後沒有 pending reply 的問題。',
    changes: [
      'X / Facebook / Threads 這類目前未支援平台會在 NewsInbox 入隊前直接攔截，不再進 NewsUrlQueue。',
      'NewsUrlQueue 背景處理遇到 unsupported_social_platform / unsafe_url 這類永久錯誤時，不再重試三次。',
      '修正 NewsInbox failed 後誤呼叫不存在的 createPendingReply()，改用 createPendingReplyFromTask() 建立 PendingReplies。',
      '混合貼多個網址時，可支援的網址仍會入隊，不支援的社群網址會在回覆中提醒。',
      '本版不導入 Apify / ByCrawl，也不支援 X / Facebook / Threads 自動擷取。'
    ]
  },
  {
    version: 'v1.10.6 PTT Over18 Detection Hotfix',
    date: '2026-06-08',
    summary: '修正 PTT 正常文章頁被誤判成滿 18 歲確認頁的問題。',
    changes: [
      '在 16_ReaderLayer.gs 內修正 PTT over18 gate 偵測邏輯。',
      '正常 PTT 文章頁若已出現 main-content 或 article-meta 結構，就不再判定為 over18 gate。',
      '不再把 ask/over18 字樣單獨視為滿 18 歲確認頁，避免正常文章頁被誤殺。',
      '整合 legacy fallback wrapper 與 PTT detector hotfix，刪除過渡用的 17 / 18 檔案。',
      '本版不修改 Jina Reader、NewsInbox schema、DeepSeek / Gemini 主流程，也不導入 Apify / ByCrawl。'
    ]
  },
  {
    version: 'v1.10.5 Reader Layer Edition',
    date: '2026-06-08',
    summary: '新增 Reader Layer，讓一般網頁優先使用 Jina Reader，PTT 走 over18 cookie 特例。',
    changes: [
      '新增 16_ReaderLayer.gs，集中管理 Jina Reader、PTT over18 與社群平台未支援偵測。',
      '#懶人包 與 #節目話題分析 的網址讀取改先走 Reader Layer，再交給 Gemini / DeepSeek。',
      'NewsInbox 自動網址分類改用 Reader Layer 取得的 mainText，避免分類 prompt 吃不到正文。',
      '保留 legacy raw HTML + Gemini extractor 作為 fallback，不刪舊流程。',
      '本版不導入 Apify、ByCrawl，也不支援 X / Facebook / Threads 自動擷取。'
    ]
  },
  {
    version: 'v1.10.4 Data Cleanup Edition',
    date: '2026-06-08',
    summary: '新增分層 help 與多資料表清理指令，讓各資料層可以安全維護。',
    changes: [
      '新增 #help 清理、#help 管理、#help 資料、#help 全部，避免主 help 過長。',
      '新增 #清空重點、#清空快讀、#清空封存、#清空新聞、#清空待回覆。',
      '所有清理都採二段式確認，且只處理目前 conversationId。',
      '#清空紀錄 改走同一套清理流程，仍會同步清除短期記憶。',
      '新增 15_DataCleanup.gs，集中管理資料清理規則與執行。'
    ]
  },
  {
    version: 'v1.10.3 Highlight Layer Edition',
    date: '2026-06-08',
    summary: '新增 #畫重點 與 TopicHighlights，讓人工標記的重要內容成為獨立資料層。',
    changes: [
      '將 #記錄 升級為 #畫重點，重要內容會寫入 TopicHighlights，而不是只留在 ConversationLog。',
      '#統整話題、無網址版 #節目話題分析、#封存本週話題 會納入 TopicHighlights。',
      '節目整理相關功能從 ConversationLog 讀資料時只讀使用者訊息，避免小浣回覆污染素材。',
      '新增 14_TopicHighlights.gs，集中管理人工重點資料表。',
      '本版不實作多資料表清理；清理功能留待後續版本。'
    ]
  },
  {
    version: 'v1.10.2 Secretary Cleanup Edition',
    date: '2026-06-07',
    summary: '收斂小浣功能定位，移除重疊低用量指令，並讓個人聊天室直接貼網址與群組行為一致。',
    changes: [
      '移除 #摘要、#摘要最近、#回顧最近、#標題、#讀網址，降低指令重疊與維護成本。',
      '直接貼網址在群組與個人聊天室都會收進 NewsInbox，不再因聊天室類型不同而走不同流程。',
      '保留 #懶人包 作為唯一明確網址快讀入口。',
      '清理不再使用的 command parsing、prompt mode、DeepSeek mode 參數與固定回覆文案。',
      '更新 help、README、CURRENT_VERSION，讓文件與實作保持一致。'
    ]
  },
  {
    version: 'v1.10.1 News Inbox Hotfix',
    date: '2026-06-06',
    summary: '修正 NewsInbox 自動分類不足仍入庫，以及 #本週新聞 LINE 換行格式不佳的問題。',
    changes: [
      '自動網址分類若回傳無效分類、待分類，或標題是網址且簡介空白，會回到 NewsUrlQueue 重試。',
      '避免分類不足的資料直接以 ok 寫入 NewsInbox。',
      '#本週新聞 改由程式端固定排版，確保分類、標題、來源網址與節目潛力分行顯示。',
      '#新聞補充 保留 DeepSeek 自然語言解析，人工補充仍可寫入待分類。'
    ]
  },
  {
    version: 'v1.10.0 News Inbox Edition',
    date: '2026-06-06',
    summary: '將直接貼網址改為新聞素材池收件分類，新增 NewsUrlQueue、NewsInbox、#本週新聞、#新聞補充與 #懶人包。',
    changes: [
      '直接貼網址不再自動吐懶人包，改為收進 NewsInbox 新聞素材池。',
      '新增 NewsUrlQueue，由 time-driven trigger 每次最多處理 2 筆網址。',
      '新增 Gemini 新聞入庫分類，儲存標題、網址、分類、50 字內簡介、觀點標籤與節目潛力。',
      '新增 #本週新聞，依分類整理最近 7 天素材，只輸出標題、來源網址與節目潛力。',
      '新增 #新聞補充，允許使用者用自然語言加網址人工補進 NewsInbox。',
      '新增 #懶人包 作為明確網址快讀指令。'
    ]
  }
];

function getBotVersionText_() {
  const current = BOT_VERSION_HISTORY[0];
  return [
    '小浣目前版本：',
    BOT_CURRENT_VERSION,
    '',
    '更新日期：' + BOT_CURRENT_VERSION_DATE,
    '',
    current.summary,
    '',
    '本次新增 / 修正：',
    formatBulletList_(current.changes),
    '',
    '想看一路以來的更新，可以輸入：',
    '#版本紀錄'
  ].join('\n');
}

function getBotVersionHistoryText_() {
  const recentHistory = BOT_VERSION_HISTORY.slice(0, BOT_VERSION_HISTORY_LIMIT);
  const blocks = recentHistory.map(function(item) {
    return [item.version + '｜' + item.date, item.summary, formatBulletList_(item.changes)].join('\n');
  });

  return ['我把最近 ' + BOT_VERSION_HISTORY_LIMIT + ' 筆版本紀錄翻出來了：', '', blocks.join('\n\n'), '', '提醒：這裡是小浣執行時內建的近期版本摘要，完整歷史仍以 GitHub 的 99_changelog.md 為準。'].join('\n');
}

function formatBulletList_(items) {
  if (!items || !Array.isArray(items) || items.length === 0) return '・目前沒有列出細項。';
  return items.map(function(item) { return '・' + item; }).join('\n');
}

// ======================================================
// 任務與 pending reply 相關回覆
// ======================================================

function getBotTextNewsInboxAccepted_(urlCount, skippedUnsupportedUrls) {
  const countText = urlCount > 1 ? '這 ' + urlCount + ' 個網址' : '這篇';
  const lines = ['收到，' + countText + '我先收進本週新聞素材池。', '我會在背景慢慢分類整理；之後用 #本週新聞，就可以看到這週的剪報。'];

  if (skippedUnsupportedUrls && skippedUnsupportedUrls.length) {
    lines.push('', '另外，有 ' + skippedUnsupportedUrls.length + ' 個網址目前不能自動入庫。v1.10.9 已支援 X / Twitter 單篇 status，Facebook / Threads 也會先走 Jina；如果仍被略過，通常代表它不是單篇貼文、網址格式不完整，或內容需要登入。', '你可以先用 #新聞補充 加上簡短說明，我會用人工補充方式收進 NewsInbox。');
  }

  return lines.join('\n');
}

function getBotTextDirectNewsBrief_(brief) {
  return String(brief || '').trim();
}

function getBotTextDirectNewsSummaryQueued_() {
  return [
    '這篇即時整理沒有在時間內完成，我先改到背景處理。',
    '整理成功後會收進本週新聞素材池；之後可以用 #本週新聞 查看。'
  ].join('\n');
}

function getBotTextDirectNewsSummaryFailed_(url, failure) {
  return [
    '這個網址目前無法自動讀取：',
    url || '',
    '',
    getBotTextReaderError_(failure),
    '',
    '你可以改用 #新聞補充，加上簡短說明與原文網址。'
  ].join('\n');
}

function getBotTextUnsupportedSocialUrl_(urls) {
  const count = urls && urls.length ? urls.length : 1;
  return [
    '這 ' + count + ' 個網址目前不能自動讀取。',
    'v1.10.9 已支援 X / Twitter 單篇 /status/{id} 貼文；請確認網址是不是單篇貼文格式。Facebook、fb.watch、Threads.com、Threads.net 會先走 Jina Reader，不會再提前攔截。',
    '',
    '你可以改用：',
    '#新聞補充 這篇大概在講某某事件，偏社群輿論，節目潛力高，後面附上原文網址'
  ].join('\n');
}

function isNewsUrlFailureReplyMode_(mode) {
  return ['news_url_failed', 'news_url_intake_failed', 'news_url_intake_error', 'news_url_unsupported'].includes(mode);
}

function getBotTextPendingDelivery_(pendingText, alsoAcceptedNewUrl, replyMode) {
  const heading = replyMode === 'news_url_unsupported' ? '部分網址未能自動收件。' : isNewsUrlFailureReplyMode_(replyMode)
    ? '先前貼的新聞未能自動收件。' : '先前的處理結果到了。';
  let text = [heading, '', pendingText || ''].join('\n');
  if (alsoAcceptedNewUrl) {
    text += ['', '另外，你這次貼的新網址我也收到了。', '網址會進背景佇列，整理後收進 NewsInbox。'].join('\n');
  }
  return text;
}

function getBotTextNewsUrlFailed_(url, failure) {
  return formatNewsUrlFailureNotice_(url, getBotTextReaderError_(failure));
}

function formatNewsUrlFailureNotice_(url, diagnostic) {
  return ['這個網址的自動整理沒有完成：', '', url || '', '', diagnostic, '', '你可以用 #新聞補充，加上網址與簡短說明，手動補進新聞素材池。'].join('\n');
}

/** Reader 的固定分類與 AI failure 分開；不憑抓取失敗猜登入牆，也不直接顯示 error/body。 */
function getReaderErrorMessages_() {
  return {
    unsafe_url: '網址未通過格式或安全檢查，請確認是可公開讀取的 HTTP/HTTPS 網址。',
    x_twitter_url_without_status_id: '這個 X 網址不是單篇貼文，請提供含 /status/{id} 的貼文連結。',
    fxtwitter_fetch_failed: 'FxTwitter 讀取服務回傳 HTTP 錯誤，請依狀態碼檢查。',
    fxtwitter_fetch_exception: '呼叫 FxTwitter 讀取服務未完成，連線原因尚未確認。',
    fxtwitter_invalid_json: 'FxTwitter 讀取服務回傳的內容不是合法 JSON。',
    fxtwitter_status_unavailable: 'FxTwitter 讀取服務沒有提供可用貼文；尚不能確認是貼文狀態或服務問題。',
    fxtwitter_empty_status_text: 'FxTwitter 讀取服務沒有提供可用的貼文文字。',
    jina_fetch_failed: 'Jina 網頁讀取服務回傳 HTTP 錯誤，請依狀態碼檢查。',
    jina_fetch_exception: '呼叫 Jina 網頁讀取服務未完成，連線原因尚未確認。',
    jina_and_legacy_failed: 'Jina 與備援讀取流程都未取得可用正文，請維護者查看 Reader 紀錄。',
    reader_empty_content: '網頁讀取有回應，但正文長度或品質未通過檢查，尚未確認頁面原因。',
    reader_sync_budget_exhausted: '本次網頁讀取的執行時間不足，未能完成處理。',
    raw_html_fetch_failed: '目標網站回傳 HTTP 錯誤，請依狀態碼檢查。',
    raw_html_fetch_exception: '連接目標網站未完成，連線原因尚未確認。',
    unsupported_content_type: '目標網址的內容類型目前不支援，請提供網頁文章或手動補充。',
    legacy_raw_html_extraction_error: '網頁正文抽取未完成，原因尚未確認，請維護者查看執行紀錄。',
    ptt_not_found: 'PTT 回傳文章不存在或已移除的 HTTP 狀態，請確認文章連結。',
    ptt_access_blocked: 'PTT 拒絕存取，請維護者檢查讀取服務。',
    ptt_unexpected_redirect: 'PTT 回傳未預期的轉址，程式未跟隨，請確認文章連結。',
    ptt_fetch_failed: 'PTT 回傳 HTTP 錯誤，請依狀態碼檢查。',
    ptt_fetch_exception: '連接 PTT 未完成，連線原因尚未確認。',
    ptt_fallback_failed: 'PTT 直接讀取與 Jina 備援均未成功，請維護者查看 PTT_READER 紀錄。',
    ptt_over18_failed: 'PTT 仍回傳年齡確認頁，尚未取得文章。',
    ptt_unexpected_page: 'PTT 回應不符合文章頁面的預期結構。',
    ptt_empty_content: 'PTT 文章正文經清理後為空，尚未取得可用內容。',
    reader_error: '網址處理未完成，原因尚未確認，請維護者查看執行紀錄。'
  };
}

function getBotTextReaderError_(failure) {
  const result = failure || {};
  if (typeof result.errorType === 'string' && result.errorType.indexOf('ai_') === 0 || result.aiResult) return getBotTextAiError_(result);
  const messages = getReaderErrorMessages_();
  const code = typeof result.errorType === 'string' && Object.prototype.hasOwnProperty.call(messages, result.errorType) ? result.errorType : 'reader_error';
  const status = normalizeAiOptionalNumber_(getReaderFailureHttpStatus_(result));
  return messages[code] + '\n錯誤代碼：' + code.toUpperCase() + (status >= 100 && status <= 599 ? '｜HTTP ' + status : '');
}

function getBotTextManualNewsSupplementNeedUrl_() { return ['我大概懂你想補一個素材，不過新聞素材池需要有網址，之後你們才找得到原文。', '你可以用這種方式丟我：', '#新聞補充 這篇大概是在講某某事件，偏社群輿論，節目潛力高，後面附上原文網址'].join('\n'); }
function getBotTextManualNewsSupplementSaved_(parsed) { return ['收到，我幫你補進本週新聞素材池了。', '我先理解成：' + (parsed.category || '待分類') + '，節目潛力：' + (parsed.topicPotential || '中') + '。'].join('\n'); }
function getBotTextWeeklyNewsNoData_(queryOptions) {
  const options = queryOptions || {};
  const periodText = '最近 ' + (Number(options.days) || DEFAULT_WEEKLY_NEWS_DAYS) + ' 天';
  const scopeParts = [periodText];

  if (options.onlyHighPotential) {
    scopeParts.push('高潛力');
  }

  if (options.categoryFilter) {
    scopeParts.push('分類「' + options.categoryFilter + '」');
  }

  return ['我翻了一下，' + scopeParts.join('、') + ' NewsInbox 還沒有可整理的新聞素材。', '你可以先直接貼網址讓我靜默收進素材池，或用 #新聞補充 手動補一筆。'].join('\n');
}

function getBotTextWeeklyNewsDiagnosticNoIssue_(queryOptions) {
  const options = queryOptions || {};
  const periodText = '最近 ' + (Number(options.days) || DEFAULT_WEEKLY_NEWS_DAYS) + ' 天';
  const scopeParts = [periodText];

  if (options.categoryFilter) {
    scopeParts.push('分類「' + options.categoryFilter + '」');
  }

  if (options.onlyHighPotential) {
    scopeParts.push('高潛力');
  }

  return '我檢查了' + scopeParts.join('、') + '的新聞分類，目前沒有明顯的低信心、待分類、故事線異常、重複素材或特殊主題誤判警告。';
}

function getBotTextWeeklyNews24HourRemoved_() {
  return [
    '#本週新聞 24小時 已在 v1.12.3 移除。',
    '請改用 #本週新聞 查看最近 7 天，或用 #本週新聞 高潛力 / #本週新聞 分類 <分類名> 聚焦素材。'
  ].join('\n');
}

// ======================================================
// 一般系統提示
// ======================================================

function getBotTextUnsupportedMessage_() { return '目前支援文字與 JPEG/PNG 圖片；貼圖、語音、影片與檔案還不能分析。私訊可以直接傳圖片，也可以回覆圖片後自然提問。'; }

function getBotTextImageError_(failure) {
  const type = typeof failure === 'string' ? failure : failure && failure.errorType;
  if (type === 'ai_timeout') return '這次看圖沒有在回覆時間內完成。圖片不會排入背景佇列，請稍後重新傳圖，或裁切重點後再試。\n' + getBotTextAiError_(failure);
  const messages = {
    image_need_quote: '請用 LINE「回覆」選取那張圖片再提問；群組用 #小浣 開頭即可，舊的 #小浣 看圖 也能繼續用。私訊可直接傳圖片。',
    image_album_unknown_index: 'LINE 沒有提供這組圖片的順序，這次尚未分析。請單張分次傳送，或回覆其中一張圖片；群組再用 #小浣 提問。',
    image_too_large: '這張圖片超過 4 MiB 的處理上限，請裁切重點或縮小後重新傳送。',
    image_unsupported_format: '這份內容不是可辨識的 JPEG/PNG 圖片，請改傳 JPG 或 PNG 截圖。',
    quoted_content_not_image: 'LINE 回傳的引用內容不是 JPEG/PNG 圖片，請重新傳圖，或回覆一張圖片再提問。',
    image_unavailable: 'LINE 沒有提供可用圖片；尚不能確認是過期、撤回或引用內容不是圖片。請重新傳圖。',
    image_download_failed: '這次沒能從 LINE 下載圖片，請稍後重新傳圖再試。',
    image_unknown_error: '這次圖片分析沒有完成，原因尚未確認，請維護者查看執行紀錄。'
  };
  const code = typeof type === 'string' && Object.prototype.hasOwnProperty.call(messages, type) ? type : 'image_unknown_error';
  const status = normalizeAiOptionalNumber_(failure && failure.httpStatus);
  return messages[code] + '\n錯誤代碼：' + code.toUpperCase() + (status >= 100 && status <= 599 ? '｜HTTP ' + status : '');
}
function getBotTextWebSearchSubjectNeeded_(quote) {
  return quote && quote.status !== 'none'
    ? '我沒讀到你引用的內容。可以重貼原文，或告訴我要查哪個主題嗎？'
    : '你想查哪個主題？可以貼原文或給我關鍵字。';
}

function getBotTextWebSearchError_(failure) {
  const result = failure && failure.aiResult || failure;
  // 已執行的觀測由共用 helper 組裝，避免重複或矛盾的搜尋狀態提示。
  return (result && result.usedWebSearch === true ? '' : '這次網路搜尋沒有完成。\n') +
    getBotTextAiError_(failure || 'ai_web_search_failed');
}
function getBotTextEmptyReply_() { return '我剛剛沒有產生有效回覆，可能是資料太少或模型沒有順利吐出內容。你可以換個說法再叫我一次。'; }
function getBotTextNoReadableUrl_() { return '我翻了一下，沒有找到可以讀取的網址。你可以確認一下連結是不是完整，或重新貼一次。'; }
function getBotTextResetDone_() { return ['這個聊天室的短期記憶清掉了，接話也從現在重新累積。', '原本的對話紀錄仍可用於引用和本週新聞。'].join('\n'); }

function getBotTextCleanupWarning_(cleanupInfo) {
  return [
    '先等一下，這個動作比較大包。',
    '',
    '你準備清理的是：' + cleanupInfo.label,
    cleanupInfo.description,
    '',
    '影響資料表：',
    formatBulletList_(cleanupInfo.affectedSheets),
    '',
    '範圍：只限目前這個聊天室，不會影響其他私訊或群組。',
    '',
    '如果你確定要繼續，請輸入：',
    cleanupInfo.confirmCommand
  ].join('\n');
}

function getBotTextCleanupDone_(cleanupInfo, cleanupResult) {
  const details = (cleanupResult.details || []).map(function(item) {
    return '・' + item.sheetName + '：' + item.count + ' 筆';
  }).join('\n');

  return [
    '整理完成。',
    '',
    '項目：' + cleanupInfo.label,
    '合計清理筆數：' + cleanupResult.total,
    '',
    details || '・沒有找到符合目前聊天室的資料',
    '',
    '我只處理目前聊天室的資料，其他私訊或群組沒有被動到。'
  ].join('\n');
}

// 相容性：保留舊函式名稱；主流程使用 getBotTextCleanupWarning_ / getBotTextCleanupDone_。
function getBotTextClearWarning_() {
  return getBotTextCleanupWarning_(getCleanupCommandInfo_('#清空紀錄'));
}

function getBotTextClearDone_(deletedCount) {
  return getBotTextCleanupDone_(getCleanupCommandInfo_('#清空紀錄 確認'), { total: deletedCount, details: [{ sheetName: SHEET_NAME, count: deletedCount }] });
}

/** 舊無參數／errorType caller 仍可使用；只呈現白名單原因，不輸出 exception 或供應商正文。 */
function getBotTextAiError_(failure) {
  const result = failure && failure.aiResult || failure || {};
  const type = normalizeAiErrorType_(typeof result === 'string' ? result : result.errorType);
  const reason = normalizeAiErrorReason_(result.errorReason) || type;
  const messages = {
    api_no_response: '連接 AI 服務時未取得有效 HTTP 回應；連線原因尚未確認，請稍後重試。',
    local_time_budget: '本次回覆的執行時間已用完，未能完成處理。請稍後重試，或把任務拆小。',
    image_download_timeout: '等待 LINE 圖片下載時逾時，尚未送交 AI 分析。請稍後重新傳圖再試。',
    missing_deepseek_api_key: 'Script Properties 缺少 DEEPSEEK_API_KEY，請維護者補上設定。',
    missing_gemini_api_key: 'Script Properties 缺少 GEMINI_API_KEY，請維護者補上設定。',
    missing_gemini_search_api_key: 'Google 搜尋尚未設定。請維護者在 Script Properties 補上 GEMINI_SEARCH_API_KEY。',
    api_response_not_json: 'AI 服務回應不是預期的 JSON 格式，請維護者檢查服務回傳。',
    provider_interrupted: 'AI 服務回報生成中斷，沒有完成答案。請稍後重試。',
    provider_paused: 'AI 服務暫停了這次工具回合，目前流程未續接完成。請維護者檢查工具續接。',
    provider_protocol_markup: 'AI 回覆混入內部工具協議文字，程式已攔截。請維護者檢查供應商回傳。',
    search_unavailable: '搜尋工具回報服務不可用，請稍後重試。',
    search_rate_limit: '搜尋工具回報請求過於頻繁，請稍後重試。',
    search_limit: '搜尋工具回報本次搜尋次數已達上限，請縮小問題範圍後重試。',
    search_invalid_input: '搜尋工具回報查詢參數無效，請維護者檢查工具請求。',
    search_query_too_long: '搜尋工具回報查詢文字太長，請縮短問題後重試。',
    search_request_too_large: '搜尋工具回報請求過大，請縮小問題範圍後重試。',
    search_tool_error: '搜尋工具回報錯誤，但錯誤原因未能辨識。請維護者檢查工具回傳。',
    search_not_executed: '這次要求搜尋，但 AI 服務沒有回傳搜尋執行紀錄。請維護者檢查搜尋設定與協議。',
    search_pending: 'AI 服務發起搜尋後沒有回傳對應結果，請維護者檢查搜尋工具回合。',
    search_result_mismatch: '搜尋呼叫與結果無法配對，請維護者檢查搜尋協議。',
    search_result_duplicate: '搜尋呼叫或結果的識別碼重複，請維護者檢查搜尋協議。',
    search_result_invalid: '搜尋結果結構不符合預期，程式未採用。請維護者檢查工具回傳。',
    search_source_url_invalid: '搜尋來源網址未通過格式或安全檢查，請維護者檢查來源欄位。',
    search_source_title_invalid: '搜尋來源標題的欄位型別不符合預期，請維護者檢查工具回傳。',
    tool_read_failed: '內部資料讀取工具未完成，原因尚未確認，請維護者檢查資料存取。',
    tool_url_read_failed: '網址工具未能取得可用正文，尚未確認是頁面或讀取服務問題。',
    tool_result_too_large: '資料工具的回傳內容超過大小上限，請縮小查詢範圍後重試。',
    ai_configuration_error: 'AI 任務設定未通過檢查，請維護者檢查模型、能力或 Script Properties。',
    ai_auth_error: 'AI 服務拒絕驗證或存取，請維護者檢查 API Key 與權限。',
    ai_rate_limit: 'AI 服務回報請求過於頻繁，請稍後重試。',
    quota_rpm: 'Gemini 已達每分鐘請求上限，請等短暫冷卻後再試。',
    quota_tpm: 'Gemini 已達每分鐘 token 上限，請稍後再試，或縮短輸入。',
    quota_rpd: 'Gemini 已達當日配額。日額度於太平洋時間午夜重置。',
    quota_zero: '這個 Gemini 專案的模型配額為零或未開通，請維護者檢查專案權限。',
    quota_unknown: 'Gemini 正在限流，回應未指出配額種類，請稍後再試。',
    ai_timeout: '等待 AI 服務回應時逾時，請稍後重試。',
    ai_provider_http_error: 'AI 服務回傳 HTTP 錯誤，請依狀態碼檢查服務或請求設定。',
    ai_empty_response: 'AI 服務沒有產生可用答案，請稍後重試。',
    ai_invalid_json: 'AI 答案無法解析成指定的 JSON 格式，請維護者檢查輸出。',
    ai_validation_error: 'AI 答案未通過資料格式或內容驗證，請維護者檢查輸出。',
    ai_invalid_provider_response: 'AI 服務回傳的格式或協議不符合預期，請維護者檢查回傳。',
    ai_finish_reason_length: 'AI 回覆達到輸出長度上限，請縮小問題範圍後重試。',
    ai_finish_reason_error: 'AI 沒有正常完成回覆，請維護者檢查生成停止原因。',
    ai_web_search_failed: '搜尋未完成，現有紀錄不足以確認細項原因，請維護者查看執行紀錄。',
    ai_required_evidence_failed: '指定資料來源未能完成讀取，請維護者檢查工具與資料存取。',
    ai_tool_limit: '這次工具呼叫超過流程上限，請縮小問題範圍後重試。',
    ai_tool_not_allowed: 'AI 要求使用未允許的工具，程式已攔截。請維護者檢查工具呼叫。',
    ai_invalid_tool_call: 'AI 回傳的工具呼叫格式不符，請維護者檢查工具協議。',
    ai_invalid_tool_arguments: 'AI 回傳的工具參數格式不符，請維護者檢查工具參數。',
    ai_unsafe_tool_url: '工具要求讀取的網址未通過安全檢查，程式已攔截。',
    ai_tool_round_limit: 'AI 要求超過目前允許的工具續接回合，請縮小問題範圍後重試。',
    ai_tool_data_unavailable: '工具所需資料表或欄位不可用，請維護者檢查資料設定。',
    ai_unknown_error: '這次處理沒有完成，原因尚未確認。請維護者查看執行紀錄。'
  };
  const status = normalizeAiOptionalNumber_(result.httpStatus);
  // 只採信 normalized result 的嚴格布林觀測；與最後錯誤原因獨立，不從來源或搜尋意圖推定。
  return (result.usedWebSearch === true ? '網路搜尋已執行，但這次完整回覆沒有完成。\n' : '') +
    messages[reason] + '\n錯誤代碼：' + reason.toUpperCase() +
    (status >= 100 && status <= 599 ? '｜HTTP ' + status : '') +
    (normalizeAiRetryNotBeforeMs_(result.retryNotBeforeMs) > Date.now()
      ? '\n最早可重試：' + formatNewsArchiveTime_(result.retryNotBeforeMs) + '（台灣時間）' : '');
}

function getBotTextRequiredEvidenceError_(failure) { return '這次沒有完成你指定的資料查詢，還不能確認是否聊過、收過或有相關內容；這不代表沒有找到。\n' + getBotTextAiError_(failure || 'ai_required_evidence_failed'); }
function getBotTextNewsArchiveError_(failure) { return '這次封存本週新聞沒有完成。\n' + getBotTextAiError_(failure); }
function getBotTextNewsArchiveNoData_() { return '最近 7 天 NewsInbox 還沒有可封存的新聞素材。你可以先貼幾個網址，或用 #新聞補充 手動補素材。'; }

function formatNewsArchiveResult_(result) {
  const period = result.period ? '\n期間：' + formatNewsArchiveTime_(result.period.startAt) + '（含） ～ ' +
    formatNewsArchiveTime_(result.period.endAt) + '（不含，台灣時間）' : '';
  if (result.status === 'completed') return '新聞封存完成，已放進 WeeklySummary，參考了 ' + result.count + ' 則素材。' + period;
  if (result.status === 'empty') return '這個到期週期沒有可封存新聞，已記錄完成，不建立空摘要。' + period;
  if (result.status === 'already_done') return '這個週期已封存，已恢復完成進度，不重複寫入。' + period;
  if (result.status === 'up_to_date') return (result.period
    ? '目前到期週期已處理，不重複封存。' : '目前還沒有到期週期，週三中午截止後才能封存。') + period;
  if (result.status === 'processing' || result.status === 'busy') return '新聞封存正在處理中，請稍後用 #狀態回報 查看。' + period;
  if (result.status === 'cancelled') return '這次封存工作已取消或由後續工作接手，沒有寫入遲到的結果。' + period;
  if (result.status === 'quota_wait') return '新聞封存等待配額，最早 ' +
    formatNewsArchiveTime_(result.retryNotBeforeMs) + '（台灣時間）可再試。' + period;
  if (result.status === 'waiting') return '本日已自動嘗試，將於下次每日檢查補跑；也可手動補跑。' + period;
  if (result.status === 'needs_attention') return '這個週期需要維護者處理後，再用 #封存本週新聞 補跑。' + period;
  return getBotTextNewsArchiveError_(result.failure) + period;
}

function getBotTextNewsArchiveDone_(archiveJson, recentCount) {
  return ['本週新聞我收好了，已經放進 WeeklySummary。', '', '主題：' + (archiveJson.topicTitle || '未命名新聞主軸'), '', '摘要：', archiveJson.summary || '已建立新聞摘要，但內容比較短。', '', '這次封存參考了 ' + recentCount + ' 則 NewsInbox 素材。', '之後用 #本週新聞 詳細，就可以拿這份新聞記憶比對過去脈絡。'].join('\n');
}
