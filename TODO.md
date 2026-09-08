# TODO

## 招新网站
- [x] 封面页（标题+会徽+立即报名/了解我们）
- [x] 了解我们页（协会介绍/部门图卡跳转公众号/活动展示）
- [x] 报名页（原有表单迁出）
- [x] 三页状态切换导航 + 顶栏会徽
- [ ] 部门招新推文链接已接入，后续如有更新替换 data.js
- [ ] 活动照片补充（如需新增，放 public/image 并更新 data.js）
- [x] 全站手机端排版（导航汉堡菜单、各页面 960/620 断点适配，含 Admin/Interview）
- [x] 官网二维码（指向 https://scauaiu.club，海报用，public/image/网站二维码.png）

## 面试打分系统
- [x] scores 表 SQL（sql/create_scores.sql，需在 Neon 执行）
- [x] 面试官打分页 /interview（口令+姓名登录、部门筛选、四维打分、评语）
- [x] 管理端汇总页 /admin（平均分排行、评语明细、导出 CSV）
- [x] 管理端淘汰/通过 + 最终部门分配 + 按部门导出通过名单（decisions 表，sql/create_decisions.sql）
- [ ] Neon 执行 decisions 建表 SQL
- [ ] Neon 执行建表 SQL、Vercel 配置环境变量 INTERVIEW_KEY / ADMIN_KEY 后上线
