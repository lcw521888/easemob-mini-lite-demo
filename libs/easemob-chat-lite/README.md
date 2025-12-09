# 环信 IM SDK 介绍

easemob-chat-lite 精简版 SDK 包含基础的单聊和聊天室功能，适用于 SDK 包体积尽量小、仅需基础收发消息功能、而无需离线推送通知等功能的情况。



## 可以通过以下方式引用 SDK:

1. 安装

```bash
npm install easemob-chat-lite --save
```

2. 引入 SDK。

```
import EC from 'easemob-chat-lite'
```

3、初始化 SDK

```javascript
const conn = new EC.connection({
	appKey: '<your app key>',
});
```

4、登录环信服务

```javascript
const options = {
	user: 'username',
	accessToken: 'accessToken',
};
conn.open(options);
```

5、发送消息

```javascript
let option = {
	chatType: 'singleChat', // 会话类型，设置为单聊。
	type: 'txt', // 消息类型。
	to: 'userID', // 消息接收方（用户 ID)。
	msg: 'message content', // 消息内容。
};
let msg = EC.message.create(option);
conn.send(msg)
	.then(() => {
		console.log('send private text Success');
	})
	.catch((e) => {
		console.log('Send private text error');
	});
```

## 参考文档

-   [Easemob Chat SDK 产品概述](https://doc.easemob.com/product/introduction.html)
-   [Easemob Chat SDK API 参考](https://doc.easemob.com/apidoc/web/index.html)
