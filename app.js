// 修正后的 app.js（仅保留全局数据，移除环信初始化逻辑）
App({
  globalData: {
    conn: null, // 仅用于存储登录页创建的环信实例
    easemobAppKey: "1119251105193810#demo" // 仅存储AppKey，供登录页读取
  },

  // 可选：全局获取环信实例的方法（无初始化逻辑）
  getEasemobConn() {
    return this.globalData.conn;
  }
});