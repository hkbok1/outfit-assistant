# 穿搭助手（outfit-assistant）

基于 React + Vite + TypeScript + Tailwind CSS 的穿搭类 Web 应用，当前为底部四 Tab 空白框架。

## 技术栈

- React 19 + TypeScript
- Vite 8
- Tailwind CSS 4（`@tailwindcss/vite` 插件）
- React Router 7
- lucide-react 图标

## 目录结构

```
src/
├── components/
│   ├── BottomNav.tsx   # 底部 Tab 导航：首页 / 衣橱 / 发现 / 我的
│   └── Placeholder.tsx  # 通用占位页
├── pages/
│   ├── HomePage.tsx    # 首页（占位）
│   ├── WardrobePage.tsx# 衣橱（占位）
│   ├── DiscoverPage.tsx# 发现（占位）
│   └── ProfilePage.tsx # 我的（占位）
├── App.tsx             # 路由 + 整体布局
└── main.tsx            # 入口（BrowserRouter）
```

## 常用命令

```bash
npm install     # 安装依赖
npm run dev     # 本地开发
npm run build   # 类型检查 + 生产构建
npm run preview # 预览生产构建
```

## 路由

| Tab   | 路径         | 页面         |
| ----- | ------------ | ------------ |
| 首页  | `/`          | HomePage     |
| 衣橱  | `/wardrobe`  | WardrobePage |
| 发现  | `/discover`  | DiscoverPage |
| 我的  | `/profile`   | ProfilePage  |
