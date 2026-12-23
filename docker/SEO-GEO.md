# 官网 SEO 与 GEO 上线说明

## 第一步，先接通现有公开文件

适用于公开的 `/api/seo/documents/robots.txt`、`llms.txt`、`llms-full.txt`、`sitemap.xml` 已有正确内容，根路径却命中占位文件的站点。这一步可独立上线，不需要重新打包应用、写文件或重复点发布。

1. 用 `nginx -T` 在服务器本机确认服务目标域名的 HTTPS 虚拟主机和现有 `/api/` 转发规则。先备份原虚拟主机配置。若有 CDN 或多层代理，先查清哪一层直接返回静态文件。不要用仓库的整份 Docker 虚拟主机覆盖现网证书和上游。
2. 将同目录的 [geo-routes.conf](geo-routes.conf) 放到该网关的 `/etc/nginx/geo-routes.conf`。在目标 `server { ... }` 中加入下面一行。已有同名精确匹配时合并规则。规则用内部跳转复用现有 `/api/`，要求它把四个文档请求和 AI Facts 页面交给 Java 服务。

   ```nginx
   include /etc/nginx/geo-routes.conf;
   ```

3. 在目标服务器运行 `nginx -t && nginx -s reload`。清理这四个根路径和 `/ai-facts` 的陈旧缓存，确认 CDN 不覆盖源站的缓存策略。其他网关使用同一组精确路径映射。
4. 比对根路径和 API 返回的正文及内容类型。第一阶段只解决路由。首页是否纳入站点地图、两份索引的详细程度、首屏 HTML 和事实内容取决于后续部署和发布数据。

## 第二步，分别更新 K8s 后端和独立 Nginx 前端

1. K8s 滚动发布 Java 服务。新版提供 `/api/seo/fragments/head/{page}` 和 `/api/seo/fragments/body/{page}` 两类公开内容片段，仅返回已转义的元数据或正文。Java 服务不需要访问前端机器、挂载目录或读取前端文件。AI 服务不参与此链路。
2. 前端执行 `npm run build`，将完整 `dist` 发布到原 Nginx 静态目录。保留各页面的 `index.html`、`seo.html`、`index.txt` 和静态资源。直接执行 `next build` 会跳过生成 `seo.html` 的步骤。发布时不要让 HTML 压缩程序删除 SSI 注释。
3. 前端 Nginx 需要支持 SSI。在 [seo-pages.conf](seo-pages.conf) 中将 `http://website_api` 改成该服务器现有 `/api/` 代理可访问的 K8s 网关或上游地址。示例默认 Java 路径保留 `/api` 前缀，`proxy_pass` 地址不带末尾斜杠。如果现网有额外路径改写、Ingress Host 要求或 HTTPS SNI 配置，请沿用现有 API 的相应设置。不要填写仅集群内可解析的 Service 名称。
4. 在对外站点的 `server` 中配置指向本机静态目录的 `root`。如果原有 `root` 只在 `location /` 内，需让新增页面规则也能使用相同目录。合并可能优先匹配的首页、列表和 API 规则，保留现有证书、上传、后台、AI 和 API 代理。将配置放到前端 Nginx，并在同一个 `server` 中引入。

   ```nginx
   include /etc/nginx/geo-routes.conf;
   include /etc/nginx/seo-pages.conf;
   ```

5. 通过 `nginx -t` 后重载。首页、关于我们、常见问题、列表和两类详情页使用本地静态页面。每次页面请求会向后端发送两个匿名 HTTP 子请求，分别获取 head 和无脚本正文，只转发必要的 moduleKey、slug 参数。CDN 不能忽略查询参数缓存详情页。公开文件使用第一步的独立规则。

旧版前端缺少 `seo.html` 时仍使用本地 `index.html`。后端连接超时或返回常见错误状态时，Nginx 保留原静态标题和前端脚本，动态 SEO 内容暂时不可用。HTML 沙箱区块、附件和交互组件不进入无脚本正文。项目自带的 Docker Compose 示例也通过 HTTP 工作，无需共享目录。

## 验收与回退

在后台可点击“核对本站公开文件”。该按钮核对当前访问域名，管理后台和官网使用不同域名时以官网验收为准。空的 AI Facts 需要单独审核并发布事实。

如需回退，先恢复页面转发规则和匹配的应用、静态资源版本，检查配置并重载。只要四份公开 API 正常，可保留第一步的根路径规则。整个过程不需要改库。

## 需要业务或运维确认的内容

- 站点全称、客户数、城市数、备案信息、电话和邮箱以企业确认的公开资料为准。核对站点品牌、页脚、首页区块、案例介绍和 SEO 文案，校对后再发布 AI Facts。发现重名文章时先核对正文及外部引用，确认保留链接后再下架。
- 关键词、分享图和摘要缺省时使用页面标题、封面或品牌 Logo 等公开值。输出回退不会批量回写 SEO 数据。需人工调整的文案走现有草稿与审核流程。
- 站点公开配置刻意隐藏系统提示词。模型生成开关和界面展示开关独立，公开问答只返回答案。确认模型供应方支持 HTTPS 后再切换并验证连通性。HTTP 告警不会直接改写服务地址。核对禁用词语料，复核记忆文件访问权限、命名方式、保留期限及删除授权。不要将个人信息放入公开文件。
