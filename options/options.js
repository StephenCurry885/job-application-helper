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

const $ = (s) => document.querySelector(s);

async function load() {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_RESUME_DATA' });
    const data = Array.isArray(res?.resumeData) ? res.resumeData : defaultData;
    $('#json').value = JSON.stringify(data, null, 2);
  } catch (e) {
    $('#json').value = JSON.stringify(defaultData, null, 2);
  }
}

function validateData(data) {
  if (!Array.isArray(data)) return false;
  for (const cat of data) {
    if (!cat || typeof cat !== 'object') return false;
    if (!Array.isArray(cat.items)) return false;
  }
  return true;
}

async function save() {
  try {
    const raw = $('#json').value;
    const data = JSON.parse(raw);
    if (!validateData(data)) throw new Error('结构不合法');
    await chrome.runtime.sendMessage({ type: 'SET_RESUME_DATA', resumeData: data });
    alert('已保存');
  } catch (e) {
    alert('保存失败：' + (e?.message || e));
  }
}

function exportFile() {
  try {
    const blob = new Blob([$('#json').value], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'resume_data.json';
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (e) { alert('导出失败'); }
}

function importFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const txt = reader.result;
      const data = JSON.parse(txt);
      if (!validateData(data)) throw new Error('结构不合法');
      $('#json').value = JSON.stringify(data, null, 2);
    } catch (e) { alert('导入失败：' + (e?.message || e)); }
  };
  reader.readAsText(file, 'utf-8');
}

window.addEventListener('DOMContentLoaded', () => {
  load();
  $('#btnSave').addEventListener('click', save);
  $('#btnExport').addEventListener('click', exportFile);
  $('#btnDefault').addEventListener('click', () => {
    $('#json').value = JSON.stringify(defaultData, null, 2);
  });
  $('#fileImport').addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (f) importFile(f);
    e.target.value = '';
  });

  // 模型配置初始化
  (async function initModel() {
    const ep = $('#modelEndpoint');
    const mn = $('#modelName');
    const key = $('#modelKey');
    const to = $('#modelTimeout');
    if (!ep || !mn || !key) return;
    try {
      const { modelConfig } = await chrome.storage.local.get('modelConfig');
      const cfg = modelConfig || {};
      ep.value = cfg.endpoint || 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent';
      mn.value = cfg.model || 'gemini-1.5-flash';
      key.value = cfg.apiKey || '';
      if (to) to.value = String(Number.isFinite(Number(cfg.timeoutMs)) ? cfg.timeoutMs : 12000);
    } catch {}
    const btn = document.getElementById('btnSaveModel');
    if (btn) {
      btn.addEventListener('click', async () => {
        try {
          let timeoutMs = 12000;
          if (to) {
            const raw = (to.value || '').trim();
            const n = parseInt(raw, 10);
            if (Number.isFinite(n)) timeoutMs = Math.min(60000, Math.max(3000, n));
          }
          const modelConfig = {
            endpoint: ep.value.trim(),
            model: mn.value.trim(),
            apiKey: key.value.trim(),
            timeoutMs,
          };
          await chrome.storage.local.set({ modelConfig });
          alert('模型配置已保存');
        } catch (e) {
          alert('保存模型配置失败：' + (e?.message || e));
        }
      });
    }
  })();

  // 测试模型调用
  (function initTestButton() {
    const btnTest = document.getElementById('btnTestModel');
    const resultEl = document.getElementById('testResult');
    if (!btnTest || !resultEl) return;
    btnTest.addEventListener('click', async () => {
      try {
        const ep = document.getElementById('modelEndpoint');
        const mn = document.getElementById('modelName');
        const key = document.getElementById('modelKey');
        const to = document.getElementById('modelTimeout');
        let timeoutMs = 12000;
        if (to) {
          const n = parseInt((to.value || '').trim(), 10);
          if (Number.isFinite(n)) timeoutMs = Math.min(60000, Math.max(3000, n));
        }
        const modelConfig = {
          endpoint: (ep?.value || '').trim(),
          model: (mn?.value || '').trim(),
          apiKey: (key?.value || '').trim(),
          timeoutMs,
        };
        await chrome.storage.local.set({ modelConfig });
        resultEl.textContent = '测试中…';
        const prompt = 'Explain how AI works in a few words';
        const res = await chrome.runtime.sendMessage({ type: 'LLM_GENERATE', prompt });
        if (res && res.ok) {
          const text = String(res.text || '');
          resultEl.textContent = '成功：' + (text ? text.slice(0, 500) : '(空响应)');
        } else {
          resultEl.textContent = '失败：' + String(res?.error || '未知错误');
        }
      } catch (e) {
        resultEl.textContent = '失败：' + String(e?.message || e);
      }
    });
  })();
});
