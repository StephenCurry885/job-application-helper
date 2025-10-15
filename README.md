# 简历自动填写助手（Chrome/Edge 扩展）

一个帮助投递官网快速填写的浏览器扩展：点击扩展图标后，右侧出现信息面板，按分类展示你预先保存的“气泡”条目；把鼠标移动到页面要填写的输入框，点击右侧气泡即可自动填入。

## 使用步骤

1. 打开 Chrome/Edge 扩展管理：
   - Chrome: 打开 `chrome://extensions`
   - Edge: 打开 `edge://extensions`
2. 打开“开发者模式”，点击“加载已解压的扩展程序”，选择本项目目录。
3. 在扩展卡片中点击“详情” -> “扩展选项”，在选项页中按你的信息编辑/粘贴 JSON 数据并保存。
4. 打开任意招聘/投递官网页面，点击浏览器右上角扩展图标。
5. 右侧会出现信息面板。将鼠标移动到要填写的输入框上，然后点击对应气泡，即可填入。

## 支持的控件类型

- 文本框（`input[type=text|email|tel|number|url|search|date|time|month|password]`）
- 文本域（`textarea`）
- 下拉框（`select`，尝试按选项值/文本匹配）
- 可编辑区域（`contenteditable`）
- 单选/复选（悬停到具体控件并点击气泡即可勾选/切换）

## 提示

- 面板不会修改网页样式，使用 Shadow DOM 隔离，避免与站点冲突。
- 如页面在“跨域 iframe”中，浏览器限制下可能无法直接填入。
- 如遇到 React/Vue 受控输入，脚本已通过原生 setter + input/change 事件尽量保证兼容。

## 自定义数据结构

数据保存在 `chrome.storage.local`，结构如下：

```json
[
  {
    "id": "personal",
    "name": "个人信息",
    "items": [ { "id": "name", "label": "姓名", "value": "张三" } ]
  }
]
```

你可以在“扩展选项”中导入/导出或编辑 JSON。
