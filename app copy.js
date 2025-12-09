// app.js
App({
  onLaunch() {
    // 展示本地存储能力
    const logs = wx.getStorageSync('logs') || []
    logs.unshift(Date.now())
    wx.setStorageSync('logs', logs)
    wx.onError((err) => {
      // 忽略 Socket 关闭的错误
      if (err.includes("closeSocket:fail task not found")) {
        console.log("忽略无关的 Socket 关闭错误：", err);
        return;
      }
      // 其他错误正常打印
      console.error("全局错误：", err);
    });
    // 登录
    wx.login({
      success: res => {
        // 发送 res.code 到后台换取 openId, sessionKey, unionId
      }
    })
  },
  globalData: {
    userInfo: null
  }
})
