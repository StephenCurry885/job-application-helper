// 背景脚本（MV3 Service Worker）

const defaultData = [
  {
    id: "personal",
    name: "个人信息",
    items: [
      { id: "name", label: "姓名", value: "张三" },
      { id: "gender", label: "性别", value: "男" },
      { id: "phone", label: "手机号码", value: "13800001111" },
      { id: "email", label: "邮箱", value: "zhangsan@example.com" },
      { id: "school", label: "学校", value: "XX大学" },
      { id: "degree", label: "学历", value: "本科" },
      { id: "major", label: "专业", value: "计算机科学与技术" },
      { id: "birth", label: "出生年月", value: "2001-08" },
      { id: "political", label: "政治面貌", value: "中共预备党员" },
      { id: "city", label: "现居城市", value: "北京" },
      { id: "target_city", label: "期望城市", value: "上海" }
    ]
  },
  {
    id: "intern",
    name: "实习经历",
    items: [
      { id: "intern1_company", label: "实习1-公司", value: "某科技有限公司" },
      { id: "intern1_title", label: "实习1-岗位", value: "后端开发实习生" },
      { id: "intern1_period", label: "实习1-起止", value: "2024.06 - 2024.09" },
      { id: "intern1_desc", label: "实习1-描述", value: "负责参与公司核心服务的接口开发与单元测试；优化 SQL 查询，接口 P95 耗时降低 30%；编写内部工具提高排障效率。" },
      { id: "intern2_company", label: "实习2-公司", value: "某互联网公司" },
      { id: "intern2_title", label: "实习2-岗位", value: "前端开发实习生" },
      { id: "intern2_period", label: "实习2-起止", value: "2023.12 - 2024.03" },
      { id: "intern2_desc", label: "实习2-描述", value: "参与后台管理系统前端重构，使用 React+TypeScript；引入组件库规范 UI；修复 20+ bug。" }
    ]
  },
  {
    id: "project",
    name: "项目经历",
    items: [
      { id: "proj1_name", label: "项目1-名称", value: "智能问答系统（校内课题）" },
      { id: "proj1_role", label: "项目1-角色", value: "后端负责人" },
      { id: "proj1_stack", label: "项目1-技术栈", value: "Python, FastAPI, MySQL, Redis, Docker" },
      { id: "proj1_desc", label: "项目1-描述", value: "设计并实现 FAQ 检索与多轮对话模块；编写 30+ 接口；搭建 CI/CD 流水线；系统日均请求 5k+。" },
      { id: "proj2_name", label: "项目2-名称", value: "招聘数据可视化平台" },
      { id: "proj2_role", label: "项目2-角色", value: "前端开发" },
      { id: "proj2_stack", label: "项目2-技术栈", value: "Vite, React, Ant Design, ECharts" },
      { id: "proj2_desc", label: "项目2-描述", value: "实现岗位搜索、筛选与图表大屏，组件化封装提升复用；Lighthouse 性能 95+。" }
    ]
  },
  {
    id: "skills",
    name: "专业技能",
    items: [
      { id: "skill_lang", label: "编程语言", value: "熟悉 Python/JavaScript/TypeScript，了解 Java/Go" },
      { id: "skill_web", label: "Web/框架", value: "熟悉 React、Node.js、Express/FastAPI；了解 Next.js" },
      { id: "skill_db", label: "数据库/中间件", value: "MySQL、Redis、MongoDB，理解事务/索引/锁" },
      { id: "skill_tool", label: "工程/工具", value: "Git、Linux、Docker、CI/CD、单元测试" }
    ]
  },
  {
    id: "honors",
    name: "荣誉奖项",
    items: [
      { id: "honor1", label: "荣誉1", value: "国家奖学金（2023）" },
      { id: "honor2", label: "荣誉2", value: "校级优秀学生（2022）" },
      { id: "honor3", label: "荣誉3", value: "ACM 校赛二等奖（2024）" }
    ]
  }
];

chrome.runtime.onInstalled.addListener(async () => {
  const { resumeData } = await chrome.storage.local.get('resumeData');
  if (!resumeData) {
    await chrome.storage.local.set({ resumeData: defaultData });
    console.log('简历助手: 已写入默认数据');
  }
});

// 点击扩展图标 -> 切换当前页的侧边面板
// 存取每个 Tab 的侧边栏可见状态
async function getOpenMap() {
  const { sidebarOpenTabs } = await chrome.storage.local.get('sidebarOpenTabs');
  return (sidebarOpenTabs && typeof sidebarOpenTabs === 'object') ? sidebarOpenTabs : {};
}
async function setOpenForTab(tabId, open) {
  const map = await getOpenMap();
  if (open) map[String(tabId)] = true; else delete map[String(tabId)];
  await chrome.storage.local.set({ sidebarOpenTabs: map });
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab?.id) return;
  const tabId = tab.id;
  const map = await getOpenMap();
  const prev = !!map[String(tabId)];
  const next = !prev;
  await setOpenForTab(tabId, next);
  // 广播要求状态到所有 frame，由内容脚本在有焦点的 frame 应用
  try {
    chrome.webNavigation.getAllFrames({ tabId }, (frames) => {
      if (chrome.runtime.lastError) {
        chrome.tabs.sendMessage(tabId, { type: 'APPLY_SIDEBAR_STATE', open: next });
        return;
      }
      if (!frames || frames.length === 0) {
        chrome.tabs.sendMessage(tabId, { type: 'APPLY_SIDEBAR_STATE', open: next });
        return;
      }
      for (const f of frames) {
        chrome.tabs.sendMessage(
          tabId,
          { type: 'APPLY_SIDEBAR_STATE', open: next },
          { frameId: f.frameId },
          () => void chrome.runtime.lastError
        );
      }
    });
  } catch (e) {
    chrome.tabs.sendMessage(tabId, { type: 'APPLY_SIDEBAR_STATE', open: next });
  }
});

// 选项页与内容脚本的数据通信
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return;
  if (message.type === 'GET_RESUME_DATA') {
    chrome.storage.local.get('resumeData').then(({ resumeData }) => {
      sendResponse({ resumeData: resumeData || defaultData });
    });
    return true; // 异步响应
  }
  if (message.type === 'SET_RESUME_DATA') {
    chrome.storage.local.set({ resumeData: message.resumeData }).then(() => {
      sendResponse({ ok: true });
    });
    return true;
  }
  if (message.type === 'OPEN_EDITOR') {
    const url = chrome.runtime.getURL('editor/index.html');
    try {
      chrome.tabs.create({ url }, () => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          sendResponse({ ok: true });
        }
      });
    } catch (e) {
      sendResponse({ ok: false, error: String(e) });
    }
    return true;
  }
  if (message.type === 'OPEN_OPTIONS') {
    const hash = typeof message.hash === 'string' ? message.hash : '';
    const url = chrome.runtime.getURL('options/options.html' + hash);
    try {
      chrome.tabs.create({ url }, () => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          sendResponse({ ok: true });
        }
      });
    } catch (e) {
      sendResponse({ ok: false, error: String(e) });
    }
    return true;
  }
  if (message.type === 'LLM_GENERATE') {
    (async () => {
      try {
        const prompt = String(message.prompt || '');
        const { modelConfig } = await chrome.storage.local.get('modelConfig');
        const cfg = modelConfig || {};
        let endpoint = String(cfg.endpoint || '').trim();
        const apiKey = String(cfg.apiKey || '').trim();
        const model = String(cfg.model || '').trim();
        if (!endpoint) { sendResponse({ ok: false, error: '未配置 endpoint' }); return; }

        // Replace {model} placeholder if present
        if (model && endpoint.includes('{model}')) {
          endpoint = endpoint.replace('{model}', encodeURIComponent(model));
        }

        // Check host permissions for non-Google endpoints to avoid silent fetch failures
        const isGoogle = /generativelanguage\.googleapis\.com/.test(endpoint);
        if (!isGoogle) {
          try {
            const origin = new URL(endpoint).origin + '/*';
            const manifest = chrome.runtime.getManifest();
            const perms = (manifest && Array.isArray(manifest.host_permissions)) ? manifest.host_permissions : [];
            const hasWildcard = perms.some(p => p === '<all_urls>' || p.startsWith('*://') || p.startsWith('https://*/') || p.startsWith('http://*/'));
            const hasExact = perms.includes(origin);
            if (!(hasWildcard || hasExact)) {
              sendResponse({ ok: false, error: `未授权的域名：请在 manifest.json 的 host_permissions 添加 "${origin}"（或使用 "https://*/" 通配符），然后重新加载扩展。` });
              return;
            }
          } catch {}
        }

        const headers = { 'Content-Type': 'application/json' };
        let url = endpoint;
        let dialect = 'gemini';
        const lower = url.toLowerCase();
        if (/\/v1\/chat\/completions\b/.test(lower) || /openai|azureopenai/.test(lower)) dialect = 'openai-chat';
        else if (/\/v1\/completions\b/.test(lower)) dialect = 'openai-completions';
        else if (/\/v1\/responses\b/.test(lower)) dialect = 'openai-responses';
        else if (isGoogle) dialect = 'gemini';

        if (isGoogle) {
          if (apiKey) {
            url += (url.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(apiKey);
            headers['x-goog-api-key'] = apiKey; // also support header style
          }
        } else if (apiKey) {
          headers['Authorization'] = 'Bearer ' + apiKey;
          // Also set common API key headers used by various gateways
          headers['x-api-key'] = apiKey;
          // Azure OpenAI often requires 'api-key' header
          if (/azureopenai|\/openai\/deployments\//i.test(lower)) headers['api-key'] = apiKey;
        }

        let body;
        if (dialect === 'openai-chat') {
          body = { model: model || 'gpt-3.5-turbo', messages: [{ role: 'user', content: prompt }], temperature: 0 };
        } else if (dialect === 'openai-completions') {
          body = { model: model || 'gpt-3.5-turbo-instruct', prompt, max_tokens: 1024, temperature: 0 };
        } else if (dialect === 'openai-responses') {
          body = { model: model || 'gpt-4o-mini', input: prompt, temperature: 0 };
        } else {
          body = { contents: [{ role: 'user', parts: [{ text: prompt }]}] };
          // Gemini 官方 API 支持 generationConfig，用于控制输出并降低延迟
          if (isGoogle) {
            body.generationConfig = {
              temperature: 0,
              maxOutputTokens: 400,
              // 强制返回 JSON，减少“模型响应异常”概率
              response_mime_type: 'application/json',
              // 一些代理可能使用 camelCase
              responseMimeType: 'application/json'
            };
          }
          // Some Gemini-compatible gateways require model in body
          if (model && !isGoogle) body.model = model;
        }

        // Azure OpenAI deployments path should not include 'model' in body
        if (/\/openai\/deployments\//i.test(lower) && (dialect === 'openai-chat' || dialect === 'openai-completions' || dialect === 'openai-responses')) {
          try { delete body.model; } catch {}
        }

        // Debug (sanitized)
        try {
          const safeHeaders = Object.assign({}, headers);
          if (safeHeaders.Authorization) safeHeaders.Authorization = 'Bearer ***';
          if (safeHeaders['x-api-key']) safeHeaders['x-api-key'] = '***';
          if (safeHeaders['api-key']) safeHeaders['api-key'] = '***';
          if (safeHeaders['x-goog-api-key']) safeHeaders['x-goog-api-key'] = '***';
          console.debug('LLM_GENERATE request', { url, dialect, model, headers: safeHeaders });
        } catch {}

        // 为避免长时间无响应，增加超时（默认 12s，可在 modelConfig.timeoutMs 自定义）
        const controller = new AbortController();
        const timeoutMs = (() => {
          const v = Number(cfg?.timeoutMs);
          if (Number.isFinite(v)) return Math.max(3000, Math.min(60000, v));
          return 12000;
        })();
        const timeoutId = setTimeout(() => controller.abort('timeout'), timeoutMs);
        const resp = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal, cache: 'no-store' });
        clearTimeout(timeoutId);
        const textRaw = await resp.text();
        let data = {};
        try { data = JSON.parse(textRaw); } catch {}
        if (!resp.ok) {
          const errDetail = data?.error?.message || data?.message || data?.detail || `${resp.status} ${resp.statusText}`;
          sendResponse({ ok: false, error: String(errDetail) });
          return;
        }
        let text = '';
        try {
          if (dialect === 'openai-chat') {
            text = data?.choices?.[0]?.message?.content || '';
          } else if (dialect === 'openai-completions') {
            text = data?.choices?.[0]?.text || '';
          } else if (dialect === 'openai-responses') {
            text = data?.output_text || data?.output?.[0]?.content?.[0]?.text || '';
          } else {
            // Gemini response shape
            const parts = data?.candidates?.[0]?.content?.parts;
            if (Array.isArray(parts)) {
              let buf = '';
              for (const p of parts) {
                if (p?.text) { buf += p.text; continue; }
                const b64 = p?.inlineData?.data || p?.inline_data?.data;
                if (b64) {
                  try { buf += atob(b64); } catch {}
                }
              }
              text = buf;
            }
            if (!text) text = data?.output_text || data?.text || '';
          }
        } catch {}
        // Treat empty text as error to avoid confusing UI '成功：(空响应)'
        if (!String(text || '').trim()) {
          let reason = '';
          if (dialect === 'gemini') {
            const br = data?.promptFeedback?.blockReason;
            if (br) reason = `（被安全策略拦截：${br}）`;
          }
          sendResponse({ ok: false, error: '模型返回空响应' + reason });
          return;
        }
        sendResponse({ ok: true, text: String(text || '') });
      } catch (e) {
        const msg = (e?.name === 'AbortError' || String(e).includes('timeout'))
          ? 'LLM请求超时，请稍后重试，或在模型配置中调整超时时间/改用规则填入'
          : String(e?.message || e);
        sendResponse({ ok: false, error: msg });
      }
    })();
    return true;
  }
  if (message.type === 'GET_SIDEBAR_STATE') {
    const tabId = sender?.tab?.id;
    if (!tabId) { sendResponse({ open: false }); return; }
    getOpenMap().then(map => sendResponse({ open: !!map[String(tabId)] }));
    return true;
  }
  if (message.type === 'SET_SIDEBAR_STATE') {
    const tabId = sender?.tab?.id;
    if (!tabId) { sendResponse({ ok: false }); return; }
    setOpenForTab(tabId, !!message.open).then(() => sendResponse({ ok: true }));
    return true;
  }
});

// 关闭 Tab 时清理状态
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const map = await getOpenMap();
  if (map[String(tabId)]) {
    delete map[String(tabId)];
    await chrome.storage.local.set({ sidebarOpenTabs: map });
  }
});
