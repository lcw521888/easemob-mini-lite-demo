// pages/login/login.js
// 获取应用实例
const app = getApp();

// 导入环信 SDK（路径不变）
import EasemobChat from "../../libs/easemob-chat-lite/Easemob-chat";

// 环信配置
const conn = new EasemobChat.connection({
  appKey: '1119251105193810#demo',
  autoReconnect: true,
  https: true, 
  autoCloseSocket: false, // 禁用自动关闭 Socket
  isMultiLoginSessions: true, // 允许同一账号多端登录（避免重复登录冲突）
  apiUrl: "https://a1.easemob.com",
});

Page({
  data: {
    hasLogin: false,
    userId: '', // 统一为 userId（和 WXML 一致）
    password: '',
  },

  onUserIdInput(e) {
    const userId = e.detail.value?.trim() || '';
    this.setData({ userId }); // 保存到 userId 变量（和 data 一致）
    console.log("输入的 userId：", this.data.userId);
  },
  onPasswordInput(e) {
    const password = e.detail.value?.trim() || '';
    this.setData({ password }); // 保存到 password 变量
    console.log("输入的密码：", this.data.password);
  },

  handleLogin() {
    const { userId, password } = this.data;
    // 1. 检查是否已登录，避免重复操作
    if (conn.isOpened()) {
      wx.showToast({ title: "已登录，即将跳转聊天页", icon: "none", duration: 1500 });
      setTimeout(() => {
        wx.redirectTo({ url: `/pages/chat/chat?toUserId=a2` }); // 跳转聊天页并传接收方ID
      }, 1000);
      return;
    }
    // 输入校验（避免空值）
    if (!userId) {
      wx.showToast({ title: "请输入 userId", icon: "none" });
      return;
    }
    if (!password) {
      wx.showToast({ title: "请输入 password", icon: "none" });
      return;
    }
    wx.showLoading({ title: "登录中..." });
    conn.open({
      user: userId,
      pwd: password
    })
    .then(() => {
      wx.hideLoading();
      wx.setStorageSync("easemob_userId", userId);
        wx.setStorageSync("easemob_pwd", password);
        // 2. 调试：打印缓存结果
        console.log("登录成功，缓存的userId：", wx.getStorageSync("easemob_userId"));
        console.log("登录成功，缓存的pwd：", wx.getStorageSync("easemob_pwd"));
      this.setData({ hasLogin: true });
      app.globalData.conn = conn; // 把环信连接实例存到全局（供聊天页使用）
      wx.setStorageSync("easemob_userId", userId); // 缓存用户ID（聊天页读取）
      // 跳转聊天页（无需等待，提示会和跳转并行，但提示不会被立刻打断）
      wx.showToast({ 
        title: "登录成功", 
        icon: "success",
        duration: 1500 
      });
    // 延迟跳转，避免提示被立刻打断
      setTimeout(() => {
        wx.redirectTo({ url: "/pages/chat/chat" }); // 登录成功跳转聊天页
      }, 1500);
    })
    .catch((reason) => {
      wx.hideLoading();
      wx.showToast({
        title: reason.message || "登录失败",
        icon: "none",
        duration: 2000
      });
    });
  },

  // sendTxtMsg() {
  //   // 保留原逻辑
  // },

  onLoad() {
      try {
        conn.removeEventHandler('contactEvent');
        conn.removeEventHandler('connectionListener');
        conn.removeEventHandler('eventName');
      } catch (e) {
        console.log("卸载登录页清理监听忽略错误：", e);
      }
  
    conn.addEventHandler('contactEvent', {
      onContactInvited: function (msg) {
        console.log('onContactInvited: ', msg);
      },
      onContactDeleted: function (msg) {
        console.log('onContactDeleted: ', msg);
      },
      onContactAdded: function (msg) {
        console.log('onContactAdded: ', msg);
      },
      onContactRefuse: function (msg) {
        console.log('onContactRefuse: ', msg);
      },
      onContactAgreed: function (msg) {
        console.log('onContactAgreed: ', msg);
      },
    });
    conn.addEventHandler("connectionListener", {
      onConnected: () => {
        console.log("✅ 环信连接成功");
      },
      onDisconnected: () => {
        console.log("❌ 环信连接断开");
        wx.showToast({ title: "连接断开", icon: "none" });
      },
      onReconnecting: () => {
        console.log("🔄 环信重连中...");
      },
    });
    conn.addEventHandler("eventName", {
      onTextMessage: function (msg) {
        console.log("📩 收到消息: ", msg);
      }
    });
  },

  // 页面卸载清理监听
  onUnload() {
    conn.removeEventHandler('contactEvent');
    conn.removeEventHandler('connectionListener');
    conn.removeEventHandler('eventName');
  }
});