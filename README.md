# 穿搭助手（outfit-assistant）

基于 React + Vite + TypeScript + Tailwind CSS 的穿搭类 Web 应用，当前为底部四 Tab 空白框架 + 本地数据模型。

## 技术栈

- React 19 + TypeScript
- Vite 8
- Tailwind CSS 4（`@tailwindcss/vite` 插件）
- React Router 7
- lucide-react 图标
- Prisma 6 + SQLite（本地库，`prisma/dev.db`）

## 目录结构

```
prisma/
└── schema.prisma        # 数据库表结构（7 张主表 + 搭配-衣物多对多关联表）
scripts/
└── verify-db.mjs         # 校验脚本：列出 dev.db 中的表与字段
src/
├── components/
│   ├── BottomNav.tsx    # 底部 Tab 导航：首页 / 衣橱 / 发现 / 我的
│   └── Placeholder.tsx  # 通用占位页
├── pages/
│   ├── HomePage.tsx     # 首页（占位）
│   ├── WardrobePage.tsx # 衣橱（占位）
│   ├── DiscoverPage.tsx # 发现（占位）
│   └── ProfilePage.tsx  # 我的（占位）
├── types/
│   └── models.ts        # 与表结构对应的 TypeScript 类型定义
├── App.tsx              # 路由 + 整体布局
└── main.tsx             # 入口（BrowserRouter）
```

## 常用命令

```bash
npm install       # 安装依赖
npm run dev       # 本地开发
npm run build     # 类型检查 + 生产构建
npm run preview   # 预览生产构建

npm run db:push     # 按 schema.prisma 建表 / 同步到 SQLite
npm run db:generate # 生成 Prisma Client
npm run db:studio   # 打开 Prisma Studio 可视化查看数据
```

## 路由

| Tab   | 路径         | 页面         |
| ----- | ------------ | ------------ |
| 首页  | `/`          | HomePage     |
| 衣橱  | `/wardrobe`  | WardrobePage |
| 发现  | `/discover`  | DiscoverPage |
| 我的  | `/profile`   | ProfilePage  |

## 数据模型

SQLite 本地库，金额一律以「分」（整数）存储，避免浮点误差。状态/分类字段在库中为 String，取值约束见 `src/types/models.ts` 的联合类型。

| 表             | 说明                                   | 主要关联 |
| -------------- | -------------------------------------- | -------- |
| `User`         | 用户（普通用户 / 达人 / 管理员）      | 拥有衣物、搭配、订单；可开一家店铺 |
| `ClothItem`    | 衣橱单件衣物（含实物照片）             | 属于 User；与 Outfit 多对多 |
| `Outfit`       | 搭配方案（一套穿搭 + 上身效果图）      | 属于 User；多件 ClothItem 组成 |
| `CreatorShop`  | 达人店铺                               | 属于 User（一对一）；包含多个 Product |
| `Product`      | 店铺在售商品（站内直接购买）           | 属于 CreatorShop |
| `Order`        | 订单（买家下单主表）                   | 属于 User（买家）；含多条 OrderItem |
| `OrderItem`    | 订单明细（锁定商品标题/图片/单价快照） | 属于 Order；可关联 Product |

关系一览：

- User 1 — N ClothItem / Outfit / Order
- User 1 — 1 CreatorShop
- CreatorShop 1 — N Product
- Order 1 — N OrderItem；Product 1 — N OrderItem
- Outfit N — N ClothItem（自动生成关联表 `_ClothItemToOutfit`）
