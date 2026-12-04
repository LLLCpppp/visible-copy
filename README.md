# 可见内容复制

一个 Chrome 和 Microsoft Edge 扩展，用来复制访客已经能看到的网页文字，或把当前屏幕里的网页图片框选为 PNG。登录后才显示的内容仍需登录。

## 安装

1. 克隆此仓库，或从 GitHub 的 **Code → Download ZIP** 下载后解压。
2. 在 Chrome 地址栏打开 `chrome://extensions/`，或在 Edge 打开 `edge://extensions/`。
3. 打开「开发者模式」，点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的文件夹。
4. 在工具栏的扩展菜单中打开「可见内容复制」。也可以将它固定到工具栏。

## 使用

- **复制文字**时，在网页上选中**屏幕内完整可见且无遮挡**的文字，打开扩展，点击「复制选中文字」。如果网页禁选文字，先开启「允许选中文字」，再返回网页进行选择。关闭开关或刷新网页可以恢复网页的选中设置。
- **复制图片**时，先将图片滚动到屏幕内，打开扩展，点击「框选图片」。在预览里拖出选区，点击「复制图片」，再粘贴到支持图片的应用。也可以用「全选可见区域」复制整个预览。PNG 取自网页当前显示的像素，清晰度取决于图片在屏幕上的显示大小。

文字复制适用于普通 HTTP 和 HTTPS 网页的主页面。选区含有移出视口或被遮挡的文字时，需要缩小选区。嵌入式网页、画布上的文字，或仍被网页事件拦截的选区，可以尝试按图片复制。

如果提示「没有读取到选区」，先在网页上确认文字已高亮，再直接打开扩展复制。如果提示「选区未通过可见性检查」，把正文滚到屏幕中部，只选无遮挡的一两行再试。

## 权限与数据

文字、截图和剪贴板操作都在本机处理。

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 点击扩展后临时访问当前标签页，读取选区或获取可见区域截图。 |
| `scripting` | 在该标签页的主页面注入选区脚本和可撤销的文字选中样式。 |
| `clipboardWrite` | 将选中的文字或 PNG 写入系统剪贴板。 |

## 开发与验证

扩展使用 Manifest V3、原生 JavaScript 和 CSS。可以直接加载仓库目录，无需构建。修改后，在扩展管理页重新加载扩展，再刷新测试网页。

| 文件 | 职责 |
| --- | --- |
| [`manifest.json`](manifest.json) | 声明扩展入口、图标和权限。 |
| [`popup.html`](popup.html)、[`popup.js`](popup.js)、[`popup.css`](popup.css) | 提供操作界面，调用当前标签页、页面脚本和剪贴板 API。 |
| [`page.js`](page.js)、[`selection.css`](selection.css) | 管理页面的选中模式并检查选区的可见性。 |
| [`image-picker.js`](image-picker.js)、[`image-picker.css`](image-picker.css) | 显示截图预览，把选区换算为原截图坐标并编码 PNG。 |

可以在 Chrome 和 Edge 中按以下步骤验证修改。

1. 在普通网页上选中一段文字，使用扩展复制，粘贴到纯文本编辑器核对。
2. 在含有 `user-select: none` 或拦截 `copy` 事件的本地测试页重复测试。切换开关或刷新网页，检查页面恢复到原有的选中设置。
3. 在含有图片的网页上框选一部分，复制后粘贴到支持图片的应用，核对选区和尺寸。再测试「全选可见区域」。

## 浏览器安装文档

- [Chrome 本地加载说明](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)
- [Edge 本地加载说明](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading)
