const util = require('../../utils/util.js');
// 导入环信 SDK
import EasemobChat from "../../libs/easemob-chat-lite/Easemob-chat";
const WebIM = EasemobChat;
const EASEMOB_APPKEY = '1119251105193810#demo';
const CONST = {
  UPLOAD_TIMEOUT: {
    IMAGE: 30000,
    VIDEO: 60000,
    FILE: 30000,
    AUDIO: 30000,
    LOCATION: 30000
  },
  // 基础消息类型（字面量定义）
  MESSAGE_TYPE: {
    TEXT: 'txt',
    IMAGE: 'img',
    VIDEO: 'video',
    FILE: 'file',
    AUDIO: 'audio',
    LOCATION: 'loc' // 位置消息类型
  },
  TYPE_NAME_MAP: {
    'txt': '文字',
    'img': '图片',
    'video': '视频',
    'file': '文件',
    'audio': '音频',
    'location': '位置' // 位置类型映射
  },
  MAX_DURATION: 30, // 视频最大时长
  DEFAULT_AVATAR: '/assets/images/avatar.jpg', // 默认头像
  EMPTY_MSG_TIP: '请输入消息内容',
  NOT_CONNECTED_TIP: '未连接IM，请重试',
  NO_RECEIVER_TIP: '未指定聊天对象',
  EMOTICONS: [ // 表情列表
    '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣',
    '😊', '😇', '🙂', '🙃', '😉', '😌', '😍', '🥰',
    '😘', '😗', '😙', '😚', '😋', '😛', '😜', '😝'
  ],
  RECORD_CONFIG: { // 录音配置
    duration: 60000, // 最长录音60秒
    sampleRate: 16000,
    numberOfChannels: 1,
    encodeBitRate: 96000,
    format: 'mp3'
  },
  // 聊天室常量
  CHAT_ROOM_DEFAULT_ID: '299207795736578', // 默认聊天室ID
  CHAT_TYPE: {
    SINGLE: 'singleChat',
    ROOM: 'chatRoom'
  }
};
Page({
  data: {
    conn: null,
    CONST: CONST,
    hasLogin: false,
    myUserId: "",
    toUserId: "a2",
    userStatus: "在线",
    activeTab: 'single', // 默认选中单聊（single/room）
    singleMessageList: [ // 单聊消息列表
      {
        id: 1,
        content: "你好！欢迎使用环信小程序聊天Demo～",
        time: "14:39",
        from: 'system',
        to: 'user',
        type: CONST.MESSAGE_TYPE.TEXT,
        isSelf: false,
        serverMsgId: '', // 新增：存储服务端消息ID
        // isPinned: false
      },
      {
        id: 2,
        content: "可以输入消息和我聊天啦～",
        time: "14:40",
        from: 'system',
        to: 'user',
        type: CONST.MESSAGE_TYPE.TEXT,
        isSelf: false,
        serverMsgId: '',
      }
    ],
    roomMessageList: [], // 聊天室消息列表
    chatRoomId: CONST.CHAT_ROOM_DEFAULT_ID, // 聊天室ID
    messageList: [], // 兼容原有逻辑，后续废弃
    showJoinRoomModal: false, // 加入聊天室弹窗显示状态
    joinRoomId: '299207795736578', // 输入的聊天室ID
    showQuitRoomModal: false, // 退出聊天室弹窗显示状态
    quitRoomId: '', // 要退出的聊天室ID（默认填充当前已加入的ID）
    leaveOtherRoomsIndex: 0, // 是否退出其他聊天室（0=否，1=是）
    chatRoomAnnouncement: '', // 聊天室公告内容
    hasFetchedAnnouncement: false, // 是否已获取过公告（用于控制空提示显示）
    isRoomMutedAll: false,
    currentTopMsgId: '',
    canToggleTop: true,
    isRoomAdmin: false,
    memberCount: 0,
    joinedChatRooms: [], // 已加入的聊天室列表
    isLoadingRooms: false, // 加载聊天室列表的状态
    noJoinedRooms: false, // 是否未加入任何聊天室
    isConversationPinned: false, // 标记当前会话是否置顶
    showConversationPinMenu: false, // 会话置顶菜单显示状态
    inputContent: "",
    lastMsgId: "",
    systemTime: "",
    showPlusMenu: false,
    isUploading: false,
    showEmojiPanel: false,
    isRecording: false,
    recordTempPath: '',
    recordDuration: 0,
    isCanceled: false,
  },
  recorderManager: null,
  reconnectTimer: null,
  inputDebounceTimer: null,
  onLoad(options) {
    this._initSystemTime();
    this._initRecorderManager();
    // 优先初始化本地conn，而非依赖全局
    this.initEasemob();
    if (options.toUserId) {
      this.setData({
        toUserId: options.toUserId
      });
    }
    if (options.chatRoomId) {
      this.setData({
        chatRoomId: options.chatRoomId,
        singleChatId: options.userId,
        activeTab: 'room' // 传入聊天室ID则默认切换到聊天室
      });
    }
    this.setData({
      joinRoomId: CONST.CHAT_ROOM_DEFAULT_ID
    });
  },
  togglePlusMenu() {
    this.setData({
      showPlusMenu: !this.data.showPlusMenu,
      showEmojiPanel: false // 关闭表情面板（避免冲突）
    });
  },
  //页面显示时重新绑定监听 ==========
  onShow() {
    const {
      conn,
      hasLogin
    } = this.data;
    console.log("onshow", conn)
    if (hasLogin && conn) {
      this.listenChatRoomEvent();
      // 若当前是聊天室标签，刷新人数
      if (this.data.activeTab === 'room' && this.data.chatRoomId) {
        this._getCurrentChatRoomDetails();
      }
      this.setData({
        canToggleTop: true
      }); // 关键：页面显示时确保按钮可点击
    }
  },
  /**
   * 置顶/取消置顶会话（单聊/聊天室）
   * 区别于消息置顶：此接口置顶整个聊天会话，而非单条消息
   */
  toggleConversationPin() {
    // 1. 解构核心数据
    const {
      activeTab, // 当前标签：single/room
      conn, // 环信连接实例
      toUserId, // 单聊对方ID
      chatRoomId, // 聊天室ID
      isConversationPinned // 当前会话置顶状态
    } = this.data;
    // 2. 基础校验
    if (!conn) {
      wx.showToast({
        title: '聊天连接未初始化',
        icon: 'none',
        duration: 2000
      });
      return;
    }

    // 2.1 单聊未指定对方ID
    if (activeTab === 'single' && !toUserId) {
      wx.showToast({
        title: '单聊对象未指定',
        icon: 'none',
        duration: 2000
      });
      return;
    }

    // 2.2 聊天室未加入
    if (activeTab === 'room' && !chatRoomId) {
      wx.showToast({
        title: '请先加入聊天室',
        icon: 'none',
        duration: 2000
      });
      return;
    }

    // 3. 构建接口参数
    const pinParams = {
      conversationId: activeTab === 'single' ? toUserId : chatRoomId, // 会话ID
      conversationType: activeTab === 'single' ? 'singleChat' : 'chatRoom', // 会话类型
      isPinned: !isConversationPinned // 切换置顶状态
    };

    // 4. 调用环信SDK置顶/取消置顶会话
    wx.showLoading({
      title: pinParams.isPinned ? '置顶中...' : '取消置顶中...',
      mask: true
    });
    conn.pinConversation(pinParams)
      .then((res) => {

        wx.hideLoading();
        // 更新本地置顶状态
        this.setData({
          isConversationPinned: pinParams.isPinned
        });
        // 提示用户
        if (isConversationPinned) {
          console.log('会话置顶成功', res);
        } else {
          console.log('会话取消置顶成功', res);
        }
        wx.showToast({
          title: pinParams.isPinned ? '会话置顶成功' : '取消会话置顶成功',
          icon: 'success',
          duration: 1500
        });
      })
      .catch((err) => {
        wx.hideLoading();
        console.error(`会话${pinParams.isPinned ? '置顶' : '取消置顶'}失败：`, err);
        // 按错误类型提示
        let errMsg = '操作失败，请重试';
        if (err.code === 403) errMsg = '无权限操作（仅群主/管理员可置顶群聊/聊天室）';
        if (err.code === 404) errMsg = '会话不存在';
        wx.showToast({
          title: errMsg,
          icon: 'none',
          duration: 2000
        });
      });
  },

  // 显示/隐藏会话置顶菜单（可选，用于按钮弹窗）
  toggleConversationPinMenu() {
    this.setData({
      showConversationPinMenu: !this.data.showConversationPinMenu
    });
  },
  // 切换Tab
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({
      activeTab: tab,
      showPlusMenu: false, // 关闭+号上拉框
      showEmojiPanel: false, // 关闭表情面板
      isRecording: false, // 停止录音（如有）
      inputContent: "" // 切换Tab时清空输入框
    });
    // 切换到聊天室：拉取聊天室信息和历史消息
    if (tab === 'room') {
      if (!this.data.chatRoomId) {
        wx.showToast({
          title: "请先加入聊天室",
          icon: "none",
          duration: 1500
        });
      } else {
        this._getCurrentChatRoomDetails(); //获取聊天室详情
      }
    }
    // 切换到单聊：拉取单聊历史消息（如有需要）
    else if (tab === 'single' && this.data.toUserId) {
      // 原有单聊历史消息逻辑可补充在此
    }
  },
  // 显示加入聊天室弹窗
  showJoinRoomModal() {
    const defaultRoomId = CONST.CHAT_ROOM_DEFAULT_ID;
    this.setData({
      showJoinRoomModal: true,
      joinRoomId: defaultRoomId,
      leaveOtherRoomsIndex: 0
    }, () => {
      // 弹窗渲染完成后，让输入框聚焦
      const query = wx.createSelectorQuery().in(this);
      wx.nextTick(() => { // 等弹窗完全渲染完再聚焦
        query.select('.room-id-input').node((res) => {
          if (res?.node) { // 判空避免报错
            res.node.focus();
          }
        }).exec();
      });
    });
  },
  /**
   * ========== 新增核心方法：获取聊天室公告 ==========
   */
  fetchChatRoomAnnouncement() {
    const {
      conn,
      chatRoomId
    } = this.data;
    // 边界校验
    if (!chatRoomId) {
      wx.showToast({
        title: '请先加入聊天室',
        icon: 'none'
      });
      return;
    }
    if (!conn || typeof conn.fetchChatRoomAnnouncement !== 'function') {
      wx.showToast({
        title: '当前SDK不支持获取公告功能',
        icon: 'none'
      });
      // 模拟公告（SDK不支持时）
      this.setData({
        chatRoomAnnouncement: '【模拟公告】欢迎加入本聊天室，请注意遵守聊天规范！',
        hasFetchedAnnouncement: true
      });
      return;
    }
    wx.showLoading({
      title: '获取公告中...'
    });
    const option = {
      roomId: chatRoomId, // 当前加入的聊天室ID
    };
    conn.fetchChatRoomAnnouncement(option)
      .then((res) => {
        wx.hideLoading();
        console.log('获取聊天室公告成功：', res);
        // 解析公告内容（不同SDK版本返回格式可能不同，需适配）
        const announcement = res?.data?.announcement || res?.announcement || '';
        this.setData({
          chatRoomAnnouncement: announcement,
          hasFetchedAnnouncement: true // 标记已获取
        });
        // 空公告提示
        if (!announcement) {
          wx.showToast({
            title: '该聊天室暂无公告',
            icon: 'none'
          });
        }
      })
      .catch((err) => {
        wx.hideLoading();
        console.error('获取聊天室公告失败：', err);
        wx.showToast({
          title: `获取失败：${err.message || '网络异常'}`,
          icon: 'none'
        });
        this.setData({
          hasFetchedAnnouncement: true
        });
      });
  },
  // 隐藏加入聊天室弹窗
  hideJoinRoomModal() {
    this.setData({
      showJoinRoomModal: false
    });
  },
  // 输入聊天室ID
  onRoomIdInput(e) {
    const value = e.detail?.value || '';
    console.log('输入框实时值：', value);
    this.setData({
      joinRoomId: value.trim() // 保留空格处理，支持手动输入修改
    });
  },

  // 选择是否退出其他聊天室
  onLeaveOtherRoomsChange(e) {
    const index = Number(e.detail.value);
    this.setData({
      leaveOtherRoomsIndex: index
    });
  },
  getChatRoomMemberCount() {
    const {
      chatRoomId
    } = this.data;
    // 边界校验：未加入聊天室
    if (!chatRoomId) {
      wx.showToast({
        title: '请先加入聊天室',
        icon: 'none'
      });
      return;
    }
    // 边界校验：环信连接未初始化
    if (!this.data.conn || !this.data.conn.getChatRoomMembers) {
      wx.showToast({
        title: '聊天连接未初始化',
        icon: 'none'
      });
      return;
    }
    wx.showLoading({
      title: '获取成员数中...'
    });
    let totalCount = 0; // 总成员数
    const limit = 50; // 每页最多50条
    // 递归获取分页成员列表（处理超过50人的情况）
    const fetchMembers = (cursor = '') => {
      this.data.conn
        .getChatRoomMembers({
          cursor,
          limit,
          chatRoomId: chatRoomId,
        })
        .then((res) => {
          console.log('获取成员数', res)
          if (res) {
            // 累加当前页成员数
            totalCount += res.data.members.length;
            // 有下一页则继续请求
            if (res.cursor && res.cursor !== cursor) {
              fetchMembers(res.cursor);
            } else {
              // 所有页请求完成，更新成员数
              this.setData({
                memberCount: totalCount
              });
              wx.hideLoading();
              wx.showToast({
                title: `共${totalCount}名成员`,
                icon: 'none'
              });
            }
          } else {
            wx.hideLoading();
            wx.showToast({
              title: '获取成员数失败',
              icon: 'none'
            });
          }
        })
        .catch((err) => {
          wx.hideLoading();
          console.error('获取聊天室成员数失败：', err);
          wx.showToast({
            title: `获取失败：${err.message || '网络异常'}`,
            icon: 'none'
          });
        });
    };
    fetchMembers();
  },
  // 加入聊天室方法
  joinChatRoom() {
    console.log('【手动触发】开始执行加入聊天室逻辑');
    const {
      conn,
      hasLogin,
      joinRoomId,
      leaveOtherRoomsIndex
    } = this.data;
    if (!joinRoomId) {
      wx.showToast({
        title: '请输入聊天室ID',
        icon: 'none'
      });
      return;
    }
    if (!this._baseValidate()) return;
    wx.showLoading({
      title: '加入聊天室中...'
    });
    // 环信加入聊天室接口调用
    if (typeof conn.joinChatRoom === 'function') {
      conn.joinChatRoom({
        roomId: joinRoomId,
        leaveOtherRooms: leaveOtherRoomsIndex === 1 // 是否退出其他聊天室
      }).then(res => {
        wx.hideLoading();
        console.log('加入聊天室成功：', res);

        const roomMemberCount = res.data?.memberCount || res.data?.participantsCount || 0;
        // 更新聊天室信息
        this.setData({
          chatRoomId: joinRoomId,
          showJoinRoomModal: false,
          memberCount: roomMemberCount // 新增：设置真实成员数
        });
        // 拉取聊天室信息和历史消息（如果_getCurrentChatRoomDetails里也拉取成员数，可保持逻辑一致）
        this._getCurrentChatRoomDetails(); //获取聊天室详情
        wx.showToast({
          title: `成功加入聊天室${joinRoomId}`,
          icon: 'success'
        });
      }).catch(err => {
        wx.hideLoading();
        console.error('加入聊天室失败：', err);
        wx.showToast({
          title: `加入失败：${err.message || '网络异常'}`,
          icon: 'none'
        });
      });
    } else {
      wx.hideLoading();
      console.log('当前环信SDK版本不支持joinChatRoom方法，使用模拟数据');
      // 模拟加入成功
      // ========== 补充内容2：模拟场景下生成随机成员数 ==========
      const mockMemberCount = Math.floor(Math.random() * 50) + 1; // 1-50随机数模拟成员数
      this.setData({
        chatRoomId: joinRoomId,
        showJoinRoomModal: false,
        memberCount: mockMemberCount, // 新增：设置模拟成员数
        // roomUserCount: Math.floor(Math.random() * 30) + 1 // 若原有roomUserCount字段，可保留或替换为memberCount
      });
      // 模拟聊天室消息
      this.setData({
        roomMessageList: [{
          id: Date.now() - 1000,
          content: `欢迎进入聊天室${joinRoomId}！当前在线人数：${mockMemberCount}人`, // 补充：消息中显示成员数
          time: this._getFormatTime(),
          from: 'system',
          to: joinRoomId,
          type: CONST.MESSAGE_TYPE.TEXT,
          isSelf: false,
          chatType: CONST.CHAT_TYPE.ROOM,
          serverMsgId: '' // 新增：存储服务端消息ID
        }]
      });
      wx.showToast({
        title: `成功加入聊天室${joinRoomId}（模拟）`,
        icon: 'success'
      });
    }
  },

  quitChatRoom() {
    // const { conn, hasLogin, quitRoomId, chatRoomId } = this.data;
    // 增加前置校验：未加入时直接提示
    if (!this.data.chatRoomId) {
      wx.showToast({
        title: "您尚未加入任何聊天室",
        icon: "none"
      });
      return;
    }
    let {
      quitRoomId,
      chatRoomId
    } = this.data;
    quitRoomId = quitRoomId || chatRoomId;
    // 基础校验（与加入聊天室一致）
    if (!this._baseValidate()) return;
    if (!quitRoomId) {
      wx.showToast({
        title: '请输入要退出的聊天室ID',
        icon: 'none'
      });
      return;
    }
    // 校验输入的ID是否是当前已加入的
    if (quitRoomId !== chatRoomId) {
      wx.showModal({
        title: '提示',
        content: `当前仅加入了${chatRoomId}，是否确认退出${quitRoomId}？`,
        success: (res) => {
          if (!res.confirm) return;
          this._doQuitRoom(quitRoomId);
        }
      });
    } else {
      this._doQuitRoom(quitRoomId);
    }
  },

  // 执行退出聊天室操作
  _doQuitRoom(roomId) {
    const {
      conn
    } = this.data;
    wx.showLoading({
      title: '退出聊天室中...'
    });

    // 环信SDK退出聊天室接口（普通成员即可调用，无需管理员）
    if (typeof conn.leaveChatRoom === 'function') {
      conn.leaveChatRoom({
        roomId: roomId
      }).then(res => {
        wx.hideLoading();
        console.log('退出聊天室成功：', res);
        // 重置聊天室相关状态
        this.setData({
          showQuitRoomModal: false,
          chatRoomId: '', // 清空当前聊天室ID
          memberCount: 0, // 原有逻辑：退出后重置成员数为0
          roomMessageList: [{
            id: Date.now(),
            content: `已退出聊天室${roomId}`,
            time: this._getFormatTime(),
            from: 'system',
            to: roomId,
            type: CONST.MESSAGE_TYPE.TEXT,
            isSelf: false,
            chatType: CONST.CHAT_TYPE.ROOM,
            serverMsgId: '' // 新增：存储服务端消息ID
          }],
          joinedChatRooms: [] // 清空已加入的聊天室列表
        });
        wx.showToast({
          title: `成功退出聊天室${roomId}`,
          icon: 'success'
        });
      }).catch(err => {
        wx.hideLoading();
        console.error('退出聊天室失败：', err);
        // 错误码适配
        const errMsg = err.code === 404 ? '聊天室不存在' :
          err.code === 403 ? '未加入该聊天室' :
          err.message || '网络异常';
        wx.showToast({
          title: `退出失败：${errMsg}`,
          icon: 'none'
        });
      });
    } else {
      // SDK不支持时的模拟逻辑
      wx.hideLoading();
      console.log('当前环信SDK版本不支持leaveChatRoom方法，使用模拟数据');
      this.setData({
        showQuitRoomModal: false,
        quitRoomId: chatRoomId,
        memberCount: 0, // 原有逻辑：模拟退出后重置成员数为0
        roomMessageList: [{
          id: Date.now(),
          content: `已退出聊天室${roomId}（模拟）`,
          time: this._getFormatTime(),
          from: 'system',
          to: roomId,
          type: CONST.MESSAGE_TYPE.TEXT,
          isSelf: false,
          chatType: CONST.CHAT_TYPE.ROOM,
          serverMsgId: '' // 新增：存储服务端消息ID
        }]
      });
      wx.showToast({
        title: `成功退出聊天室${roomId}（模拟）`,
        icon: 'success'
      });
    }
  },
  _getCurrentChatRoomDetails() {
    const {
      conn,
      hasLogin,
      chatRoomId
    } = this.data;
    if (!hasLogin || !conn || !chatRoomId) {
      wx.showToast({
        title: "缺少聊天室ID",
        icon: "none"
      });
      return;
    }

    this.setData({
      isLoadingRooms: true
    });
    // 严格按官方示例调用 getChatRoomDetails
    conn.getChatRoomDetails({
        chatRoomId
      })
      .then((res) => {
        wx.hideLoading();
        console.log("当前聊天室详情：", res);
        // 更新页面数据（单个聊天室）
        this.setData({
          joinedChatRooms: [{
            roomId: chatRoomId,
            name: res.name || chatRoomId,
            memberCount: res.memberCount || 0,
            ...res
          }],
          isLoadingRooms: false,
          noJoinedRooms: false,
          memberCount: res.memberCount || 0
        });
      })
      .catch((err) => {
        wx.hideLoading();
        console.error("获取聊天室详情失败：", err);
        this.setData({
          isLoadingRooms: false,
          noJoinedRooms: true,
          joinedChatRooms: []
        });
        wx.showToast({
          title: `获取失败：${err.message}`,
          icon: "none"
        });
      });
  },
  // 格式化消息项（统一单聊/聊天室消息结构）
  _formatMsgItem(msg) {
    const userId = this.data.myUserId || '';
    return {
      id: msg.id || new Date().getTime(),
      serverMsgId: msg.serverMsgId || msg.id || '', // 新增：优先使用服务端ID
      from: msg.from,
      to: msg.to,
      content: msg.msg || msg.content || msg.url || '',
      time: this._getFormatTime(new Date(msg.timestamp || Date.now())),
      type: msg.type || CONST.MESSAGE_TYPE.TEXT,
      isSelf: msg.from === userId, // 是否是自己发送的消息
      length: msg.length || msg.duration || '', // 音频时长
      fileName: msg.filename || '', // 文件名
      chatType: msg.chatType // 消息类型（singleChat/chatRoom）
    };
  },
  _initSystemTime() {
    const now = new Date();
    const hour = now.getHours().toString().padStart(2, '0');
    const minute = now.getMinutes().toString().padStart(2, '0');
    this.setData({
      systemTime: `今天 ${hour}:${minute}`
    });
  },

  _initRecorderManager() {
    this.recorderManager = wx.getRecorderManager();
    this.recorderManager.onStart(() => {
      console.log('[录音] 开始录音');
      this.setData({
        isCanceled: false
      });
      this.setData({
        isRecording: true
      });
    });
    this.recorderManager.onStop((res) => {
      console.log('[录音] 结束录音：', res);
      this.setData({
        isRecording: false,
        recordTempPath: res.tempFilePath,
        recordDuration: res.duration
      });
      if (this.data.isCanceled) {
        return;
      }
      this._uploadMediaFile(res.tempFilePath, CONST.MESSAGE_TYPE.AUDIO, res);
    });
    this.recorderManager.onError((err) => {
      console.error('[录音] 录音失败：', err);
      this.setData({
        isRecording: false,
        isUploading: false
      });
      wx.hideLoading();
      wx.showToast({
        title: `录音失败：${err.errMsg}`,
        icon: 'none'
      });
    });
  },
  _getFormatTime(date = new Date()) {
    const hour = date.getHours().toString().padStart(2, '0');
    const minute = date.getMinutes().toString().padStart(2, '0');
    return `${hour}:${minute}`;
  },

  _baseValidate() {
    const {
      conn,
      hasLogin,
      toUserId,
      chatRoomId,
      activeTab,
      isUploading
    } = this.data;
    if (isUploading) {
      wx.showToast({
        title: "操作中，请稍后...",
        icon: "none",
        duration: 1000
      });
      return false;
    }
    // 详细日志定位连接问题
    console.log('【IM连接校验】', {
      hasLogin,
      connExist: !!conn,
      connOpened: conn?.isOpened ? conn.isOpened() : false,
      activeTab,
      toUserId,
      chatRoomId
    });
    // conn可能存在但未初始化完成，增加空值保护
    if (!hasLogin || !conn || (typeof conn.isOpened === 'function' && !conn.isOpened())) {
      wx.showToast({
        title: CONST.NOT_CONNECTED_TIP,
        icon: "none"
      });
      // 自动触发重连
      if (!hasLogin && conn) {
        this._reconnectEasemob();
      }
      return false;
    }
    // 适配：验证当前Tab的聊天对象 
    if (activeTab === 'single' && !toUserId) {
      wx.showToast({
        title: CONST.NO_RECEIVER_TIP,
        icon: "none"
      });
      return false;
    }
    if (activeTab === 'room' && !chatRoomId && !this.data.showJoinRoomModal) {
      wx.showToast({
        title: "未指定聊天室ID，请先加入",
        icon: "none"
      });
      this.setData({
        showJoinRoomModal: true
      });
      return false;
    }
    return true;
  },
  // 确保conn正确初始化并绑定监听
  initEasemob() {
    const myUserId = wx.getStorageSync("easemob_userId");
    const password = wx.getStorageSync("easemob_pwd");

    // 配置SDK
    WebIM.config = {
      appkey: EASEMOB_APPKEY,
      apiUrl: 'https://a1.easemob.com', // 明确配置API地址
      isMultiLoginSessions: true,
      autoReconnect: true,
      autoReconnectNum: 5, // 增加重连次数
      autoReconnectInterval: 3000 // 重连间隔
    };
    if (!myUserId || !password) {
      wx.showToast({
        title: "未检测到登录信息",
        icon: "none"
      });
      wx.redirectTo({
        url: "/pages/login/login"
      });
      return;
    }
    try {
      // 创建连接实例（完整配置）
      const conn = new WebIM.connection({
        appKey: EASEMOB_APPKEY,
        autoReconnect: true,
        https: true,
        autoCloseSocket: false,
        isMultiLoginSessions: true,
        useOwnUploadFun: true,
        apiUrl: 'https://a1.easemob.com'
      });
      // 绑定监听，再登录（避免登录成功后监听未生效）
      this.setData({
        conn,
        myUserId
      });
      this.listenChatRoomEvent(); // 提前注册，而非登录后
      this._bindConnListener(conn);
      // 执行登录
      this._loginEasemob(conn, myUserId, password);
    } catch (error) {
      console.error("创建环信连接失败：", error);
      wx.showToast({
        title: "初始化连接失败",
        icon: "none"
      });
      wx.redirectTo({
        url: "/pages/login/login"
      });
    }
  },
  // 重连方法
  _reconnectEasemob() {
    const {
      conn,
      myUserId
    } = this.data;
    const password = wx.getStorageSync("easemob_pwd");
    if (!myUserId || !password || !conn) {
      wx.redirectTo({
        url: "/pages/login/login"
      });
      return;
    }
    wx.showLoading({
      title: "重新连接中..."
    });
    conn.open({
      user: myUserId,
      pwd: password,
    }).then(() => {
      wx.hideLoading();
      this.setData({
        hasLogin: true
      });
      wx.showToast({
        title: "重连成功",
        icon: "success"
      });
      // 重连成功后拉取聊天室信息
      if (this.data.activeTab === 'room') {
        this._getCurrentChatRoomDetails(); //获取聊天室详情
        if (this.data.chatRoomId) {
          this.setData({
            isLoadingRooms: true
          });
        }

      }
    }).catch((err) => {
      wx.hideLoading();
      wx.showToast({
        title: `重连失败：${err.message}`,
        icon: "none"
      });
    });
  },
  // 优化登录逻辑，增加状态校验
  _loginEasemob(conn, userId, password) {
    wx.showLoading({
      title: "连接中..."
    });
    // 先关闭可能存在的旧连接
    if (conn.isOpened && conn.isOpened()) {
      conn.close();
    }
    conn.open({
      user: userId,
      pwd: password
    }).then(() => {
      wx.hideLoading();
      // 验证连接状态
      const isConnected = conn.isOpened && conn.isOpened();
      this.setData({
        hasLogin: isConnected
      });
      if (isConnected) {
        wx.showToast({
          title: "连接成功",
          icon: "success"
        });
        // 登录成功后，若当前是聊天室则拉取信息
        if (this.data.activeTab === 'room') {
          this._getCurrentChatRoomDetails(); //获取聊天室详情

        }
        // 监听聊天室事件
        this.listenChatRoomEvent();
        // 获取聊天室列表（可选）
        this.getChatRoomsList();
      } else {
        wx.showToast({
          title: "连接状态异常",
          icon: "none"
        });
        this._reconnectEasemob();
      }
    }).catch((err) => {
      wx.hideLoading();
      console.error('环信登录失败：', err);
      wx.showToast({
        title: `连接失败：${err.message || err.code}`,
        icon: "none"
      });
      // 清除无效登录信息
      wx.removeStorageSync("easemob_userId");
      wx.removeStorageSync("easemob_pwd");
      setTimeout(() => {
        wx.redirectTo({
          url: "/pages/login/login"
        });
      }, 1500);
    });
  },
  // 完善连接监听，增加连接状态同步
  _bindConnListener(conn) {
    try {
      conn.removeEventHandler("chatPageListener");
    } catch (e) {
      console.log("移除旧监听忽略错误：", e);
    }
    conn.addEventHandler("chatPageListener", {
      onTextMessage: (msg) => {
        this._handleReceiveMessage(msg, CONST.MESSAGE_TYPE.TEXT);
        console.log("收到文本消息:", msg);
      },
      onImageMessage: (msg) => {
        this._handleReceiveMessage(msg, CONST.MESSAGE_TYPE.IMAGE);
        console.log("收到图片消息:", msg);
      },
      onVideoMessage: (msg) => {
        this._handleReceiveMessage(msg, CONST.MESSAGE_TYPE.VIDEO);
        console.log("收到视频消息:", msg);
      },
      onFileMessage: (msg) => {
        this._handleReceiveMessage(msg, CONST.MESSAGE_TYPE.FILE);
        console.log("收到文件消息:", msg);
      },
      onAudioMessage: (msg) => {
        this._handleReceiveMessage(msg, CONST.MESSAGE_TYPE.AUDIO);
        console.log("收到音频消息:", msg);
      },
      onLocationMessage: (msg) => {
        this._handleReceiveMessage(msg, CONST.MESSAGE_TYPE.LOCATION);
        console.log("收到位置消息:", msg);
      },
      // 撤回消息
      onRecallMessage: function (msg) {
        console.log('Recalling the message success', msg);
        console.log('recall message ext', msg?.ext);
        this._handleRecallMessage(msg);
      }.bind(this),
      // 新增接收透传消息监听
      onCmdMessage: (msg) => {
        console.log("[CMD消息] 收到透传消息：", msg);
        // 适配：双Tab过滤消息
        const {
          activeTab,
          toUserId,
          chatRoomId
        } = this.data;
        if (activeTab === 'single' && msg.from !== toUserId) return;
        if (activeTab === 'room' && msg.to !== chatRoomId) return;
        wx.showModal({
          title: "收到透传消息",
          content: `动作：${msg.action}\n扩展信息：${JSON.stringify(msg.ext)}`,
          showCancel: false
        });
      },
      onCustomMessage: (msg) => {
        console.log("[自定义消息] 收到消息：", msg);
        // 双Tab过滤消息
        const {
          activeTab,
          toUserId,
          chatRoomId
        } = this.data;
        if (activeTab === 'single' && msg.from !== toUserId) return;
        if (activeTab === 'room' && msg.to !== chatRoomId) return;
        const timeStr = this._getFormatTime();
        const newMsg = {
          id: msg.id || Date.now(),
          serverMsgId: msg.id || '', // 新增：存储服务端ID
          content: `自定义消息：${msg.customEvent}`,
          time: timeStr,
          from: msg.from,
          to: msg.to,
          type: 'custom',
          customEvent: msg.customEvent,
          customExts: msg.customExts,
          isSelf: false,
          chatType: msg.chatType
        };
        // 添加到对应消息列表
        this._addMsgToCorrespondingList(newMsg, msg.chatType);
        this._scrollToBottom();
        // 可选：自定义业务逻辑（比如解析商品卡片、红包等）
        if (msg.customEvent === "goods_card") {
          wx.showModal({
            title: "收到商品卡片",
            content: `商品：${msg.customExts.title}\n价格：${msg.customExts.price}`,
            confirmText: "查看商品",
            success: (res) => {
              if (res.confirm) {
                // 跳转到商品页
                wx.navigateTo({
                  url: `/pages/goods/detail?id=${msg.customExts.goodsId}`
                });
              }
            }
          });
        }
      },
      onConnected: () => {
        console.log("[聊天页] 环信连接成功");
        // ✅ 关键：同步连接状态到data
        this.setData({
          hasLogin: true
        });
        const conn = this.data.conn;
        if (!conn) {
          console.log("环信连接实例不存在，跳过拉取会话列表");
          return;
        }
        // SDK是否支持getServerConversations方法
        if (typeof conn.getServerConversations === 'function') {
          // 调用接口拉取会话列表
          conn.getServerConversations({
            pageSize: 50, // 每页拉取50条会话
            cursor: '', // 分页游标（首次为空）
            includeEmptyConversations: true // 包含空会话（无消息的会话）
          }).then((res) => {
            console.log("服务端会话列表拉取成功：", res);
            // 可选：将会话列表存储到data，供页面渲染
            if (res.data && res.data.length > 0) {
              this.setData({
                conversationList: res.data, // 会话列表数据
                nextCursor: res.cursor // 分页游标（用于加载下一页）
              });
              if (!this.data.toUserId && this.data.activeTab === 'single') {
                this.setData({
                  toUserId: res.data[0]?.userId || res.data[0]?.groupId
                });
              }
            }
          }).catch((error) => {
            console.error("服务端会话列表拉取失败：", error);
            wx.showToast({
              title: "拉取会话列表失败",
              icon: "none"
            });
          });
        } else {
          console.log("当前环信SDK版本过低，无getServerConversations方法");
          this.getConversationsByHistoryMsg(conn);
        }
      },
      // 补全getConversationsByHistoryMsg方法
      getConversationsByHistoryMsg(conn) {
        const {
          myUserId
        } = this.data;
        // 拉取历史消息，反向生成会话列表
        conn.getHistoryMessages({
          pageSize: 100,
          chatType: "singleChat",
          to: "",
          sort: "desc"
        }).then((res) => {
          console.log("历史消息拉取成功（模拟会话列表）：", res);
          // 去重生成会话列表逻辑（按需实现）
          const conversationMap = {};
          res.data?.forEach(msg => {
            const targetId = msg.from === myUserId ? msg.to : msg.from;
            if (!conversationMap[targetId]) {
              conversationMap[targetId] = {
                userId: targetId,
                lastMessage: msg,
                updateTime: msg.timestamp || Date.now()
              };
            }
          });
          this.setData({
            conversationList: Object.values(conversationMap)
          });
        }).catch((err) => {
          console.error("历史消息拉取失败：", err);
        });
      },
      onDisconnected: () => {
        console.log("[聊天页] 环信连接断开");
        // 同步断开状态到data
        this.setData({
          hasLogin: false
        });
        wx.showToast({
          title: "连接断开，重新登录中...",
          icon: "none"
        });
        if (!this.reconnectTimer) {
          this.reconnectTimer = setTimeout(() => {
            this._reconnectEasemob();
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
          }, 3000);
        }
      },
      onReconnecting: () => {
        console.log("[聊天页] 环信重连中...");
      },
      onError: (error) => {
        console.error("[聊天页] 环信错误：", error);
        // 错误码处理：401=token失效，需要重新登录
        if (error.code === 401) {
          this.setData({
            hasLogin: false
          });
          wx.removeStorageSync("easemob_userId");
          wx.removeStorageSync("easemob_pwd");
          wx.redirectTo({
            url: "/pages/login/login"
          });
        }
      }
    });
  },

  // ========== 新增：聊天室事件监听（补全原代码缺失的方法） ==========
  listenChatRoomEvent() {
    const {
      conn
    } = this.data;
    if (!conn) {
      console.log("环信连接实例不存在，跳过聊天室事件监听");
      return;
    }

    // 先移除旧的聊天室事件监听器（避免重复注册）
    try {
      conn.removeEventHandler("chatRoomEventListener");
    } catch (e) {
      console.log("移除旧聊天室监听器忽略错误：", e);
    }

    // 注册聊天室事件监听器（按官方示例）
    conn.addEventHandler("chatRoomEventListener", {
      onChatroomEvent: (msg) => {
        console.log("[聊天室事件] 完整参数：", JSON.stringify(msg));
        const {
          operation,
          chatroomId,
          target,
          memberCount,
          data
        } = msg;
        // 根据不同事件类型处理逻辑
        switch (operation) {
          // 1. 聊天室一键禁言

          case 'muteAllMembers':
            wx.showToast({
              title: `聊天室${chatroomId}已被一键禁言`,
              icon: "none",
              duration: 3000
            });
            // 可选：更新页面状态（比如禁用输入框）
            if (this.data.chatRoomId === chatroomId) {
              this.setData({
                isRoomMutedAll: true
              });
            }
            break;

            // 2. 解除聊天室一键禁言
          case 'unmuteAllMembers':
            wx.showToast({
              title: `聊天室${chatroomId}已解除一键禁言`,
              icon: "success",
              duration: 3000
            });
            // 可选：恢复输入框状态
            if (this.data.chatRoomId === chatroomId) {
              this.setData({
                isRoomMutedAll: false
              });
            }
            break;

            // 3. 禁言指定成员
          case 'muteMember':
            // 若被禁言的是当前用户，提示并禁用输入
            if (target === this.data.myUserId) {
              wx.showModal({
                title: "提示",
                content: `你已被聊天室${chatroomId}禁言`,
                showCancel: false
              });
              this.setData({
                isSelfMuted: true
              });
            } else {
              // 其他成员被禁言，仅提示
              this._addSystemMsgToRoom(`用户${target}已被禁言`, chatroomId);
            }
            break;

            // 4. 解除指定成员禁言
          case 'unmuteMember':
            if (target === this.data.myUserId) {
              wx.showToast({
                title: "你已被解除禁言",
                icon: "success"
              });
              this.setData({
                isSelfMuted: false
              });
            } else {
              this._addSystemMsgToRoom(`用户${target}已被解除禁言`, chatroomId);
            }
            break;

            // 5. 有成员加入聊天室
          case 'memberPresence':
            console.log('聊天室有新成员加入，当前人数：', memberCount); // 打印人数
            // 优先从事件参数更新人数（核心补充逻辑）
            if (this.data.chatRoomId === chatroomId && memberCount !== undefined) {
              this.setData({
                memberCount: memberCount
              }); // 直接更新页面
              this._addSystemMsgToRoom(`用户${target}加入了聊天室，当前在线${memberCount}人`, chatroomId);
            } else {
              // 兼容：无memberCount时再调用接口
              this._addSystemMsgToRoom(`用户${target}加入了聊天室`, chatroomId);
              this._getCurrentChatRoomDetails();
            }
            break;

            // 6. 有成员退出聊天室
          case 'memberAbsence':
            console.log('聊天室有成员退出，当前人数：', memberCount); // 打印人数
            // 优先从事件参数更新人数（核心补充逻辑）
            if (this.data.chatRoomId === chatroomId && memberCount !== undefined) {
              this.setData({
                memberCount: memberCount
              }); // 直接更新页面
              this._addSystemMsgToRoom(`用户${target}退出了聊天室，当前在线${memberCount}人`, chatroomId);
            } else {
              // 兼容：无memberCount时再调用接口
              this._addSystemMsgToRoom(`用户${target}退出了聊天室`, chatroomId);
              this._getCurrentChatRoomDetails();
            }
            break;

            // 7. 成员被移出聊天室
          case 'removeMember':
            if (target === this.data.myUserId) {
              // 当前用户被踢出，清空聊天室状态
              wx.showModal({
                title: "提示",
                content: `你已被移出聊天室${chatroomId}`,
                showCancel: false,
                success: () => {
                  this.setData({
                    chatRoomId: '',
                    roomMessageList: [],
                    isSelfMuted: false,
                    isRoomMutedAll: false
                  });
                }
              });
            } else {
              this._addSystemMsgToRoom(`用户${target}被移出聊天室`, chatroomId);
            }
            break;

            // 8. 聊天室被解散
          case 'destroy':
            wx.showModal({
              title: "提示",
              content: `聊天室${chatroomId}已被解散`,
              showCancel: false,
              success: () => {
                // 清空当前聊天室状态
                if (this.data.chatRoomId === chatroomId) {
                  this.setData({
                    chatRoomId: '',
                    roomMessageList: [],
                    isSelfMuted: false,
                    isRoomMutedAll: false
                  });
                }
              }
            });
            break;
            // 9. 更新聊天室公告
          case 'updateAnnouncement':
            this._addSystemMsgToRoom(`聊天室公告更新：${data.announcement}`, chatroomId);
            break;
            // 10. 删除聊天室公告
          case 'deleteAnnouncement':
            this._addSystemMsgToRoom(`聊天室公告已删除`, chatroomId);
            break;
            // 11. 转让聊天室
          case 'changeOwner':
            this._addSystemMsgToRoom(`聊天室${chatroomId}已转让给用户${target}`, chatroomId);
            break;
            // 12. 添加/移除管理员
          case 'setAdmin':
            this._addSystemMsgToRoom(`用户${target}已被设为聊天室管理员`, chatroomId);
            break;
          case 'removeAdmin':
            this._addSystemMsgToRoom(`用户${target}已被移除聊天室管理员`, chatroomId);
            break;

            // 13. 自定义属性更新/删除
          case 'updateChatRoomAttributes':
            this._addSystemMsgToRoom(`聊天室自定义属性更新：${JSON.stringify(data.attributes)}`, chatroomId);
            break;
          case 'removeChatRoomAttributes':
            this._addSystemMsgToRoom(`聊天室自定义属性已删除：${data.keys.join(',')}`, chatroomId);
            break;

            // 其他事件（可按需扩展）
          default:
            console.log(`[聊天室事件] 未处理的事件类型：${operation}`);
            break;
        }
      }
    });
    console.log("聊天室事件监听器已注册");
  },

  // ========== 辅助方法：添加系统消息到聊天室列表 ==========
  _addSystemMsgToRoom(content, chatroomId) {
    // 仅当当前在该聊天室时，添加系统消息
    if (this.data.chatRoomId !== chatroomId) return;

    const newSysMsg = {
      id: Date.now(),
      serverMsgId: '', // 新增：存储服务端ID
      content: content,
      time: this._getFormatTime(),
      from: 'system',
      to: chatroomId,
      type: CONST.MESSAGE_TYPE.TEXT,
      isSelf: false,
      chatType: CONST.CHAT_TYPE.ROOM
    };

    this.setData({
      roomMessageList: this.data.roomMessageList.concat(newSysMsg)
    });
    this._scrollToBottom();
  },
  // 获取聊天室列表
  getChatRoomsList() {
    const {
      conn
    } = this.data;
    if (!conn || !this.data.hasLogin) return;
    if (typeof conn.getChatRooms === 'function') {
      conn.getChatRooms({
        pageNum: 1,
        pageSize: 20
      }).then(res => {
        console.log('聊天室列表：', res);
      }).catch(err => {
        console.error('获取聊天室列表失败：', err);
      });
    }
  },
  // 处理撤回消息（适配双Tab）
  _handleRecallMessage(msg) {
    const {
      activeTab,
      singleMessageList,
      roomMessageList
    } = this.data;
    let targetList = activeTab === 'single' ? singleMessageList : roomMessageList;
    const newMsgList = targetList.map(item => {
      // 匹配服务端消息ID
      if (item.serverMsgId === msg.mid || item.id === msg.mid) {
        return {
          ...item,
          content: "[消息已撤回]",
          isRecalled: true
        };
      }
      return item;
    });
    if (activeTab === 'single') {
      this.setData({
        singleMessageList: newMsgList
      });
    } else {
      this.setData({
        roomMessageList: newMsgList
      });
    }
    wx.showToast({
      title: "消息已撤回",
      icon: "none"
    });
  },
  // 将消息添加到对应列表（单聊/聊天室）
  _addMsgToCorrespondingList(newMsg, chatType) {
    let updateData = {};
    if (chatType === CONST.CHAT_TYPE.SINGLE) {
      updateData.singleMessageList = this.data.singleMessageList.concat(newMsg);
    } else if (chatType === CONST.CHAT_TYPE.ROOM) {
      updateData.roomMessageList = this.data.roomMessageList.concat(newMsg);
    }
    updateData.lastMsgId = `msg-${newMsg.id}`;
    this.setData(updateData);
  },
  _handleReceiveMessage(msg, type) {
    const {
      activeTab,
      toUserId,
      chatRoomId
    } = this.data;
    if (msg.chatType === CONST.CHAT_TYPE.SINGLE) {
      if (activeTab !== 'single' || msg.from !== toUserId) return;
    } else if (msg.chatType === CONST.CHAT_TYPE.ROOM) {
      if (activeTab !== 'room' || msg.to !== chatRoomId) return;
    }
    const timeStr = this._getFormatTime();
    const durationMs = msg.body?.duration || msg.duration || 0;
    let newMsg = {};
    if (type === CONST.MESSAGE_TYPE.LOCATION) {
      newMsg = {
        id: Date.now(),
        serverMsgId: msg.id || '', // 新增：存储服务端ID
        content: `位置：${msg.addr || '未知位置'}（纬度：${msg.lat}，经度：${msg.lng}）`,
        time: timeStr,
        from: msg.from,
        to: msg.to,
        type: type,
        isSelf: false,
        chatType: msg.chatType
      };
    } else {
      newMsg = {
        id: Date.now(),
        serverMsgId: msg.id || '', // 新增：存储服务端ID
        content: msg.url || msg.msg,
        time: timeStr,
        from: msg.from,
        to: msg.to,
        type: type,
        isSelf: false,
        fileName: msg.filename || (type === CONST.MESSAGE_TYPE.VIDEO ? `video_${Date.now()}.mp4` : type === CONST.MESSAGE_TYPE.AUDIO ? `audio_${Date.now()}.mp3` : ""),
        fileSize: msg.file_length || 0,
        length: type === CONST.MESSAGE_TYPE.AUDIO ?
          Math.ceil((msg.duration || this.data.recordDuration) / 1000) :
          msg.duration || 0,
        thumbTempFilePath: msg.thumbTempFilePath || "",
        chatType: msg.chatType
      };
    }
    this._addMsgToCorrespondingList(newMsg, msg.chatType);
    this._scrollToBottom();
  },
  _scrollToBottom() {
    const query = this.createSelectorQuery ? this.createSelectorQuery() : wx.createSelectorQuery().in(this);
    query.select('.message-list').boundingClientRect(rect => {
      if (!rect) return;
      wx.pageScrollTo({
        scrollTop: rect.bottom,
        duration: 100,
        fail: (err) => {
          console.error("滚动到底部失败：", err);
          wx.pageScrollTo({
            scrollTop: 999999,
            duration: 0
          });
        }
      });
    }).exec();
  },
  onInputChange(e) {
    const inputValue = e?.detail?.value || "";
    if (this.inputDebounceTimer) clearTimeout(this.inputDebounceTimer);
    this.inputDebounceTimer = setTimeout(() => {
      this.setData({
        inputContent: inputValue.trim()
      });
    }, 100);
  },
  //聊天室支持发送消息
  sendMsg() {
    if (!this._baseValidate()) return;
    const {
      inputContent,
      toUserId,
      myUserId,
      activeTab,
      chatRoomId
    } = this.data;
    if (!inputContent) {
      wx.showToast({
        title: CONST.EMPTY_MSG_TIP,
        icon: "none"
      });
      return;
    }
    const timeStr = this._getFormatTime();
    // 区分单聊/聊天室消息参数
    const chatType = activeTab === 'single' ? CONST.CHAT_TYPE.SINGLE : CONST.CHAT_TYPE.ROOM;
    const targetId = activeTab === 'single' ? toUserId : chatRoomId;
    // 生成前端临时ID，服务端ID后续更新
    const frontMsgId = Date.now();
    const newMsg = {
      id: frontMsgId,
      serverMsgId: '', // 先置空，发送成功后更新
      content: inputContent,
      time: timeStr,
      from: myUserId,
      to: targetId,
      type: CONST.MESSAGE_TYPE.TEXT,
      isSelf: true,
      chatType: chatType
    };
    // 添加到对应消息列表
    this._addMsgToCorrespondingList(newMsg, chatType);
    this.setData({
      inputContent: "",
      lastMsgId: `msg-${newMsg.id}`,
      showEmojiPanel: false
    });
    try {
      // 生成环信消息ID
      const easemobMsgId = this.data.conn.getUniqueId ? this.data.conn.getUniqueId() : frontMsgId + '_' + Math.random().toString(36).substr(2, 9);
      const msg = WebIM.message.create({
        id: easemobMsgId,
        type: 'txt',
        to: targetId,
        msg: inputContent,
        chatType: chatType
      });
      msg.from = myUserId;
      this.data.conn.send(msg).then((res) => {
        console.log("消息发送成功", res);
        wx.showToast({
          title: "文字消息发送成功",
          icon: "success",
          duration: 1500
        });
        const serverMsgId = res.id || res.serverMsgId || res.msgId || easemobMsgId;
        console.log("服务端返回的消息ID：", serverMsgId);
        const updateKey = chatType === CONST.CHAT_TYPE.SINGLE ? 'singleMessageList' : 'roomMessageList';
        const newMsgList = [...this.data[updateKey]];
        const lastMsgIndex = newMsgList.findIndex(item => item.id === frontMsgId && item.isSelf);
        if (lastMsgIndex >= 0) {
          newMsgList[lastMsgIndex].serverMsgId = serverMsgId; // 更新为服务端真实ID
          this.setData({
            [updateKey]: newMsgList
          });
        }
        this._scrollToBottom();
      }).catch((e) => {
        console.error("文字消息发送失败：", JSON.stringify(e));
        wx.showToast({
          title: "发送失败：网络异常",
          icon: "none"
        });
        // 发送失败回滚对应列表
        if (chatType === CONST.CHAT_TYPE.SINGLE) {
          this.setData({
            singleMessageList: this.data.singleMessageList.slice(0, -1)
          });
        } else {
          this.setData({
            roomMessageList: this.data.roomMessageList.slice(0, -1)
          });
        }
      });
    } catch (e) {
      console.error("创建文字消息失败：", JSON.stringify(e));
      wx.showToast({
        title: "消息发送异常",
        icon: "none"
      });
      // 创建失败回滚对应列表
      if (chatType === CONST.CHAT_TYPE.SINGLE) {
        this.setData({
          singleMessageList: this.data.singleMessageList.slice(0, -1)
        });
      } else {
        this.setData({
          roomMessageList: this.data.roomMessageList.slice(0, -1)
        });
      }
    }
  },
  //触发自定义消息
  triggerSendCustomMsg() {
    this.setData({
      showPlusMenu: false
    });
    this.sendCustomMsg(
      "red_packet", // 自定义事件：红包
      {
        amount: "2.00",
        desc: "恭喜发财",
        packetId: "88888"
      }, // 红包信息）
      {
        from: this.data.myUserId,
        to: this.data.toUserId,
        type: "personal"
      }
    );
  },
  togglePlusMenu() {
    this.setData({
      showPlusMenu: !this.data.showPlusMenu,
      showEmojiPanel: false
    });
  },
  toggleEmojiPanel() {
    this.setData({
      showEmojiPanel: !this.data.showEmojiPanel,
      showPlusMenu: false
    });
    console.log("表情面板状态切换：", this.data.showEmojiPanel); // 新增日志，便于调试
  },
  selectEmoji(e) {
    const emoji = e.currentTarget.dataset.emoji;
    if (!emoji) return;
    this.setData({
      inputContent: this.data.inputContent + emoji
    });
    console.log("选择表情：", emoji, "输入框内容：", this.data.inputContent);
  },
  // 手动隐藏表情面板（如点击空白处/发送消息时）
  hideEmojiPanel() {
    this.setData({
      showEmojiPanel: false
    });
  },
  clearInput() {
    this.setData({
      inputContent: ''
    });
  },
  //消息置顶，本次功能不支持没有方法
  toggleTopMessage() {
    // 1. 基础校验：连接状态 + 聊天类型权限
    if (this.data.currentTopMsgId) {
      // 取消置顶逻辑
      this.setData({
        currentTopMsgId: ''
      });
      wx.showToast({
        title: '已取消置顶'
      });
    } else {
      // 置顶逻辑（示例：取最后一条消息ID）
      const msgList = this.data.singleMessageList;
      if (msgList.length === 0) {
        wx.showToast({
          title: '暂无消息可置顶',
          icon: 'none'
        });
        return;
      }
      const lastMsgId = msgList[msgList.length - 1].id;
      this.setData({
        currentTopMsgId: lastMsgId
      });
      wx.showToast({
        title: '已置顶最新消息'
      });
    }
    if (!this._baseValidate()) return;
    const {
      activeTab,
      canToggleTop,
      isRoomAdmin,
      chatRoomId
    } = this.data;
    // 2. 聊天室场景：仅管理员可置顶
    if (activeTab === 'room' && !isRoomAdmin) {
      wx.showToast({
        title: "仅聊天室管理员可置顶消息",
        icon: "none"
      });
      return;
    }
    if (!canToggleTop) return;
    this.setData({
      canToggleTop: false
    }); // 点击后先禁用，避免重复操作
    const {
      singleMessageList,
      conn,
      currentTopMsgId,
      toUserId
    } = this.data;
    if (currentTopMsgId) {
      this._cancelSingleTopMessage(currentTopMsgId);
      return;
    }
    const validMsgList = singleMessageList.filter(item =>
      (item.serverMsgId || item.id) && // 必须有ID
      !item.isRecalled && // 未撤回
      item.from !== 'system' // 非系统消息
    );
    if (validMsgList.length === 0) {
      wx.showToast({
        title: "无有效消息可置顶",
        icon: "none"
      });
      // 关键：1.5秒后重置可点击状态
      setTimeout(() => {
        this.setData({
          canToggleTop: true
        });
      }, 1500);
      return;
    }
    // 6. 获取最后一条有效消息（优先用服务端ID）
    const lastValidMsg = validMsgList[validMsgList.length - 1];
    const realMsgId = lastValidMsg.serverMsgId || lastValidMsg.id;
    wx.showLoading({
      title: "置顶中..."
    });
    const options = {
      conversationType: activeTab === 'single' ? 'singleChat' : 'chatRoom',
      conversationId: activeTab === 'single' ? toUserId : chatRoomId,
      messageId: realMsgId
    };
    // 8. 调用置顶接口
    conn.pinMessage(options).then(() => {
      wx.hideLoading();
      wx.showToast({
        title: "消息置顶成功",
        icon: "success"
      });
      // 9. 更新本地消息置顶状态
      const newMsgList = singleMessageList.map(item =>
        (item.serverMsgId === realMsgId || item.id === realMsgId) ?
        {
          ...item,
          isPinned: true
        } :
        item
      );
      this.setData({
        singleMessageList: newMsgList,
        currentTopMsgId: realMsgId,
        canToggleTop: true // 重置可点击状态
      });
      // 10. 滚动到置顶消息
      this._scrollToMsg(realMsgId);
    }).catch((err) => {
      wx.hideLoading();
      console.error("置顶失败：", err);
      wx.showToast({
        title: `置顶失败：${err.message || '网络异常'}`,
        icon: "none"
      });
      // 关键：失败后也要重置可点击状态
      this.setData({
        canToggleTop: true
      });
    });
  },
  _cancelSingleTopMessage(topMsgId) {
    const {
      singleMessageList,
      conn,
      toUserId,
      activeTab,
      chatRoomId
    } = this.data;
    wx.showLoading({
      title: "取消置顶中..."
    });
    // 构造取消置顶参数
    const options = {
      conversationType: activeTab === 'single' ? 'singleChat' : 'chatRoom',
      conversationId: activeTab === 'single' ? toUserId : chatRoomId,
      messageId: topMsgId
    };
    // 调用取消置顶接口（环信SDK：unpinMessage）
    conn.unpinMessage(options).then(() => {
      wx.hideLoading();
      wx.showToast({
        title: "取消置顶成功",
        icon: "success"
      });
      // 更新本地状态
      const newMsgList = singleMessageList.map(item =>
        (item.serverMsgId === topMsgId || item.id === topMsgId) ?
        {
          ...item,
          isPinned: false
        } :
        item
      );
      this.setData({
        singleMessageList: newMsgList,
        currentTopMsgId: '',
        canToggleTop: true // 重置可点击状态
      });
    }).catch((err) => {
      wx.hideLoading();
      console.error("取消置顶失败：", err);
      wx.showToast({
        title: `取消失败：${err.message || '网络异常'}`,
        icon: "none"
      });
      this.setData({
        canToggleTop: true
      }); // 失败后重置
    });
  },
  // 语音消息录制
  toggleRecord() {
    const {
      isRecording
    } = this.data;
    if (!this._baseValidate()) return;
    if (isRecording) {
      this.recorderManager.stop();
    } else {
      wx.authorize({
        scope: 'scope.record',
        success: () => {
          wx.showToast({
            title: '开始录音...',
            icon: 'none',
            duration: 1000
          });
          this.recorderManager.start(CONST.RECORD_CONFIG);
          this.setData({
            showPlusMenu: false
          });
        },
        fail: () => {
          wx.showModal({
            title: '权限申请',
            content: '需要录音权限才能发送语音消息，请前往设置开启',
            confirmText: '去设置',
            success: (res) => {
              if (res.confirm) {
                wx.openSetting();
              }
            }
          });
        }
      });
    }
  },
  //取消音频录制
  cancelRecord() {
    this.setData({
      isCanceled: true
    });
    if (this.data.isRecording) {
      this.recorderManager.stop();
    }
    this.setData({
      isRecording: false,
      recordTempPath: '',
      recordDuration: 0,
      isUploading: false
    });
    wx.hideLoading();
    wx.showToast({
      title: "取消成功",
      icon: "none",
      duration: 1500
    });
  },
  // 发送图片消息
  sendImage() {
    if (!this._baseValidate()) return;
    this.setData({
      showPlusMenu: false
    });
    wx.chooseImage({
      count: 1,
      sizeType: ["original", "compressed"],
      sourceType: ["album"],
      success: (res) => {
        this._uploadMediaFile(res.tempFilePaths[0], CONST.MESSAGE_TYPE.IMAGE, res);
      },
      fail: () => {
        this.setData({
          isUploading: false
        });
        wx.hideLoading();
        wx.showToast({
          title: "选择图片失败",
          icon: "none"
        });
      }
    });
  },
  // 发送自定义消息（custom类型）
  sendCustomMsg(customEvent = "default_custom_event", customExts = {}, ext = {}) {
    if (!this._baseValidate()) return;
    const {
      conn,
      myUserId,
      toUserId,
      activeTab,
      chatRoomId
    } = this.data;
    const chatType = activeTab === 'single' ? CONST.CHAT_TYPE.SINGLE : CONST.CHAT_TYPE.ROOM;
    const targetId = activeTab === 'single' ? toUserId : chatRoomId;
    const customOption = {
      type: "custom", // 消息类型固定为custom
      chatType: chatType, // 单聊/聊天室
      to: targetId, // 接收方ID
      from: myUserId, // 发送方ID（必填，避免参数缺失）
      customEvent: customEvent, // 自定义事件（必填，标识消息业务类型）
      customExts: (() => {
        const result = {};
        for (const key in customExts) {
          if (customExts.hasOwnProperty(key)) {
            result[key] = String(customExts[key]); // 强制转字符串，避免客户端解析失败
          }
        }
        return result;
      })(),
      ext: ext || {
        sendTime: Date.now().toString()
      },
      id: conn.getUniqueId ? conn.getUniqueId() : Date.now() + '_' + Math.random().toString(36).substr(2, 9)
    };
    try {
      const customMsg = WebIM.message.create(customOption);
      conn.send(customMsg).then((res) => {
        console.log("[自定义消息] 发送成功：", res);
        const serverMsgId = res.id || res.serverMsgId || res.msgId || customOption.id;
        wx.showToast({
          title: "自定义消息发送成功",
          icon: "success"
        });
        const timeStr = this._getFormatTime();
        const newMsg = {
          id: customOption.id,
          serverMsgId: serverMsgId, // 存储服务端ID
          content: `自定义消息：${customEvent}`,
          time: timeStr,
          from: myUserId,
          to: targetId,
          type: 'custom', // 自定义消息类型标识
          customEvent: customEvent,
          customExts: customExts,
          isSelf: true,
          chatType: chatType
        };
        this._addMsgToCorrespondingList(newMsg, chatType);
        this._scrollToBottom();
      }).catch((err) => {
        console.error("[自定义消息] 发送失败：", err);
        wx.showToast({
          title: `自定义消息发送失败：${err.message}`,
          icon: "none"
        });
      });
    } catch (e) {
      console.error("[自定义消息] 创建失败：", e);
      wx.showToast({
        title: "自定义消息创建失败",
        icon: "none"
      });
    }
  },
  // 发送CMD透传消息
  sendCMDMessage(action = "default_action", ext = {}) {
    if (!this._baseValidate()) return;
    const {
      conn,
      myUserId,
      toUserId,
      activeTab,
      chatRoomId
    } = this.data;
    const chatType = activeTab === 'single' ? CONST.CHAT_TYPE.SINGLE : CONST.CHAT_TYPE.ROOM;
    const targetId = activeTab === 'single' ? toUserId : chatRoomId;

    const cmdOption = {
      type: "cmd", // 消息类型固定为cmd
      chatType: chatType, // 单聊/聊天室
      to: targetId, // 接收方ID
      from: myUserId, // 发送方ID（必填，避免参数缺失）
      action: action, // 自定义透传动作（必填，比如"read_msg"/"online_status"）
      ext: ext || {
        key: "cmd_ext"
      }, // 扩展字段（可选，按需传）
      id: conn.getUniqueId ? conn.getUniqueId() : Date.now() + '_' + Math.random().toString(36).substr(2, 9) // 环信必填的消息唯一ID
    };
    try {
      const cmdMsg = WebIM.message.create(cmdOption);
      conn.send(cmdMsg).then((res) => {
        console.log("[CMD消息] 发送成功：", res);
        wx.showToast({
          title: "透传消息发送成功",
          icon: "success"
        });
      }).catch((err) => {
        console.error("[CMD消息] 发送失败：", err);
        wx.showToast({
          title: `透传消息发送失败：${err.message}`,
          icon: "none"
        });
      });
    } catch (e) {
      console.error("[CMD消息] 创建失败：", e);
      wx.showToast({
        title: "透传消息创建失败",
        icon: "none"
      });
    }
  },
  // 发送视频消息
  sendVideo() {
    if (!this._baseValidate()) return;
    this.setData({
      showPlusMenu: false
    });
    wx.chooseVideo({
      sourceType: ["album", "camera"],
      maxDuration: CONST.MAX_DURATION,
      camera: "back",
      success: (res) => {
        this._uploadMediaFile(res.tempFilePath, CONST.MESSAGE_TYPE.VIDEO, res);
      },
      fail: (err) => {
        this.setData({
          isUploading: false
        });
        wx.hideLoading();
        wx.showToast({
          title: `选择视频失败：${err.errMsg}`,
          icon: "none"
        });
        console.error("选择视频失败：", err);
      }
    });
  },
  // 发送文件消息
  sendFile() {
    if (!this._baseValidate()) return;
    this.setData({
      showPlusMenu: false
    });
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      success: (res) => {
        const tempFile = res.tempFiles[0];
        this._uploadMediaFile(tempFile.path, CONST.MESSAGE_TYPE.FILE, res, tempFile);
      },
      fail: (err) => {
        this.setData({
          isUploading: false
        });
        wx.hideLoading();
        wx.showToast({
          title: `选择文件失败：${err.errMsg}`,
          icon: "none"
        });
        console.error("选择文件失败：", err);
      }
    });
  },
  // 发送位置消息（仅发送，无地图展示）
  sendLocation() {
    if (!this._baseValidate()) return;
    this.setData({
      showPlusMenu: false
    });
    wx.chooseLocation({
      success: (res) => {
        console.log('[位置选择] 成功：', res);
        this._sendLocationMessage(res);
      },
      fail: (err) => {
        if (err.errMsg !== 'chooseLocation:fail cancel') {
          wx.showToast({
            title: `选择位置失败：${err.errMsg}`,
            icon: 'none'
          });
          console.error('[位置选择] 失败：', err);
        }
      }
    });
  },
  // 消息撤回逻辑
  recallLastMsg() {
    if (!this._baseValidate()) return;
    const {
      singleMessageList,
      roomMessageList,
      conn,
      myUserId,
      activeTab,
      toUserId,
      chatRoomId
    } = this.data;
    const msgList = activeTab === 'single' ? singleMessageList : roomMessageList;

    // 筛选自己发送的未撤回消息
    const myUnRecalledMsg = msgList.filter(item => item.isSelf && !item.isRecalled);
    if (myUnRecalledMsg.length === 0) {
      wx.showToast({
        title: "暂无可撤回的消息",
        icon: "none"
      });
      return;
    }
    // 获取最后一条可撤回的消息
    const lastMsg = myUnRecalledMsg[myUnRecalledMsg.length - 1];
    // 优先使用服务端返回的ID
    const realServerMsgId = lastMsg.serverMsgId || lastMsg.msgId;
    // 校验服务端ID是否存在
    if (!realServerMsgId) {
      wx.showToast({
        title: "消息ID无效，无法撤回",
        icon: "none"
      });
      console.error("撤回失败：消息无服务端ID", lastMsg);
      return;
    }
    const chatType = activeTab === 'single' ? CONST.CHAT_TYPE.SINGLE : CONST.CHAT_TYPE.ROOM;
    const targetId = activeTab === 'single' ? toUserId : chatRoomId;
    // 构造正确的撤回参数
    const recallOption = {
      mid: realServerMsgId, // 必须使用服务端返回的真实ID
      to: targetId?.toString() || '', // 接收方ID（单聊为对方ID，聊天室为房间ID）
      chatType: chatType // 单聊/聊天室
    };
    console.log("发起撤回请求参数：", recallOption);
    // 调用环信撤回接口
    conn.recallMessage(recallOption)
      .then((res) => {
        console.log("撤回成功", res);
        // 更新本地消息列表
        let newMsgList = msgList.map(item => {
          if (item.serverMsgId === realServerMsgId || item.id === lastMsg.id) {
            return {
              ...item,
              content: "[消息已撤回]",
              isRecalled: true
            };
          }
          return item;
        });
        if (activeTab === 'single') {
          this.setData({
            singleMessageList: newMsgList
          });
        } else {
          this.setData({
            roomMessageList: newMsgList
          });
        }
        wx.showToast({
          title: "撤回成功",
          icon: "success"
        });
      })
      .catch((error) => {
        console.log("撤回失败详情：", error);
        let errMsg = "撤回失败";
        if (error.message?.includes("Invalid parameter")) {
          errMsg = "参数错误（消息ID/接收方ID非法）";
        } else if (error.code === 500) {
          errMsg = "超过2分钟无法撤回";
        } else if (error.code === 403) {
          errMsg = "无撤回权限（聊天室需管理员）";
        } else if (error.code === 404) {
          errMsg = "消息不存在或已撤回";
        } else if (error.code === 401) {
          errMsg = "登录态失效，请重新登录";
          this.setData({
            hasLogin: false
          });
          wx.redirectTo({
            url: "/pages/login/login"
          });
        }
        wx.showToast({
          title: errMsg,
          icon: "none"
        });
      });
  },
  // 删除单聊会话
  deleteSingleChatConversation() {
    wx.showModal({
      title: '确认删除',
      content: '删除后将清空该会话的服务器漫游消息，且无法恢复，是否确认？',
      confirmColor: '#ff3b30',
      // 箭头函数自动绑定外层 this
      success: (res) => {
        if (res.confirm) {
          const options = {
            channel: 'a2',
            chatType: 'singleChat',
            deleteRoam: true,
          };

          const {
            conn
          } = this.data;
          conn.deleteConversation(options)
            .then((res) => {
              console.log('会话删除成功：', res);
              this.setData({
                singleMessageList: [],
              });
              wx.showToast({
                title: '会话删除成功',
                icon: 'success',
                duration: 2000,
              });
            })
            .catch((e) => {
              console.error('会话删除失败：', e);
              wx.showToast({
                title: '删除失败：' + (e.message || '未知错误'),
                icon: 'none',
                duration: 2000,
              });
            });
        }
      }
    });
  },
  // 删除单条消息
  deleteSingleMessage(e) {
    const that = this;
    const serverMsgId = e.currentTarget.dataset.serverMsgId; // 关键：绑定服务端ID
    if (!serverMsgId) {
      wx.showToast({
        title: '消息ID为空',
        icon: 'none',
        duration: 2000,
      });
      return;
    }
    // 二次确认（防止误删）
    wx.showModal({
      title: '确认删除',
      content: '删除后该消息将从服务器移除，无法恢复，是否确认？',
      confirmColor: '#ff3b30',
      success(res) {
        if (res.confirm) {
          const options = {
            targetId: 'a2', // 单聊：对方ID；群聊：群组ID
            chatType: 'singleChat', // 会话类型：singleChat/ groupChat
            messageIds: [serverMsgId],
          };
          console.log('删除消息的消息体', options)
          const {
            conn
          } = that.data;
          conn.removeHistoryMessages(options)
            .then((res) => {
              console.log('消息删除成功：', res);
              const newMsgList = that.data.singleMessageList.filter(item => item.id !== serverMsgId);
              that.setData({
                singleMessageList: newMsgList,
              });
              wx.showToast({
                title: '消息删除成功',
                icon: 'success',
                duration: 2000,
              });
            })
            .catch((e) => {
              console.error('消息删除失败：', e);
              // 7. 失败提示
              wx.showToast({
                title: '删除失败：' + (e.message || '未知错误'),
                icon: 'none',
                duration: 2000,
              });
            });
        }
      },
    });
  },
  // 切换消息置顶/取消置顶状态
  togglePinMessage() {
    if (!this._baseValidate()) return;
    const {
      currentOperateMsg,
      conn
    } = this.data;
    if (!currentOperateMsg || !currentOperateMsg.serverMsgId) {
      wx.showToast({
        title: "消息ID无效",
        icon: "none"
      });
      this.hideMsgMenu();
      return;
    }
    wx.showLoading({
      title: "处理中..."
    });
    // 判断当前是否已置顶
    const isPinned = currentOperateMsg.isPinned || false;
    const options = {
      conversationType: currentOperateMsg.chatType || (this.data.activeTab === 'single' ? CONST.CHAT_TYPE.SINGLE : CONST.CHAT_TYPE.ROOM),
      conversationId: currentOperateMsg.chatType === CONST.CHAT_TYPE.SINGLE ?
        currentOperateMsg.to :
        currentOperateMsg.to,
      messageId: currentOperateMsg.serverMsgId,
      isPinned: !isPinned // 切换状态：置顶→取消，取消→置顶
    };
    // 调用环信置顶接口
    conn.pinMessage(options).then(() => {
      wx.hideLoading();
      wx.showToast({
        title: !isPinned ? "消息置顶成功" : "取消置顶成功",
        icon: "success"
      });
      // 更新本地消息置顶状态
      this._updateMsgPinnedStatus(currentOperateMsg, !isPinned);
      this.hideMsgMenu();
    }).catch((err) => {
      wx.hideLoading();
      console.error("置顶操作失败：", err);
      wx.showToast({
        title: `操作失败：${err.message || '网络异常'}`,
        icon: "none"
      });
      this.hideMsgMenu();
    });
  },
  stopPropagation(e) {
    e.stopPropagation();
  },
  // 消息置顶/取消置顶
  pinMessage() {
    if (!this._baseValidate()) return;
    const {
      currentOperateMsg,
      conn
    } = this.data;
    if (!currentOperateMsg || !currentOperateMsg.serverMsgId) {
      wx.showToast({
        title: "消息ID无效",
        icon: "none"
      });
      this.hideMsgMenu();
      return;
    }
    wx.showLoading({
      title: "处理中..."
    });
    // 构造置顶参数
    const options = {
      conversationType: currentOperateMsg.chatType, // singleChat/chatRoom
      conversationId: currentOperateMsg.chatType === CONST.CHAT_TYPE.SINGLE ?
        currentOperateMsg.to :
        currentOperateMsg.to, // 单聊为对方ID，聊天室为房间ID
      messageId: currentOperateMsg.serverMsgId
    };
    conn.pinMessage(options).then(() => {
      wx.hideLoading();
      wx.showToast({
        title: "消息置顶成功",
        icon: "success"
      });
      // 更新本地消息置顶状态
      this._updateMsgPinnedStatus(currentOperateMsg, true);
      this.hideMsgMenu();
    }).catch((err) => {
      wx.hideLoading();
      console.error("消息置顶失败：", err);
      wx.showToast({
        title: `置顶失败：${err.message || '网络异常'}`,
        icon: "none"
      });
      this.hideMsgMenu();
    });
  },
  // 发送位置消息
  _sendLocationMessage(locationRes) {
    const {
      conn,
      myUserId,
      toUserId,
      activeTab,
      chatRoomId
    } = this.data;
    // ========== 适配：区分单聊/聊天室 ==========
    const chatType = activeTab === 'single' ? CONST.CHAT_TYPE.SINGLE : CONST.CHAT_TYPE.ROOM;
    const targetId = activeTab === 'single' ? toUserId : chatRoomId;

    if (!myUserId || !targetId) {
      wx.showToast({
        title: '缺少聊天对象ID，无法发送位置',
        icon: 'none'
      });
      return;
    }
    // 本地无地图展示
    const easemobMsgId = conn.getUniqueId ? conn.getUniqueId() : Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    try {
      const locationMsg = WebIM.message.create({
        id: easemobMsgId,
        from: myUserId,
        type: CONST.MESSAGE_TYPE.LOCATION,
        to: targetId,
        chatType: chatType,
        lng: locationRes.longitude,
        lat: locationRes.latitude,
        content: `位置：${locationRes.name || locationRes.address}（纬度：${locationRes.latitude}，经度：${locationRes.longitude}）`,
        addr: locationRes.address || locationRes.name || '未知位置'
      });
      locationMsg.from = myUserId;
      // 发送消息
      conn.send(locationMsg).then((res) => {
        console.log("[位置消息] 发送成功：", res);
        // 提取服务端ID
        const serverMsgId = res.id || res.serverMsgId || res.msgId || easemobMsgId;
        // 本地添加消息到对应列表
        const timeStr = this._getFormatTime();
        const newMsg = {
          id: Date.now(),
          serverMsgId: serverMsgId, // 存储服务端ID
          content: `位置：${locationRes.name || locationRes.address}（纬度：${locationRes.latitude}，经度：${locationRes.longitude}）`,
          time: timeStr,
          from: myUserId,
          to: targetId,
          type: CONST.MESSAGE_TYPE.LOCATION,
          isSelf: true,
          chatType: chatType
        };
        this._addMsgToCorrespondingList(newMsg, chatType);
        this._scrollToBottom();
        wx.showToast({
          title: "位置发送成功",
          icon: "success"
        });
      }).catch((err) => {
        console.error("[位置消息] 发送失败：", err);
        wx.showToast({
          title: "位置发送失败",
          icon: "none"
        });
        // 发送失败回滚本地消息
        if (chatType === CONST.CHAT_TYPE.SINGLE) {
          this.setData({
            singleMessageList: this.data.singleMessageList.slice(0, -1)
          });
        } else {
          this.setData({
            roomMessageList: this.data.roomMessageList.slice(0, -1)
          });
        }
      });
    } catch (e) {
      console.error("[位置消息] 创建失败：", e);
      wx.showToast({
        title: "位置消息创建失败",
        icon: "none"
      });
      if (chatType === CONST.CHAT_TYPE.SINGLE) {
        this.setData({
          singleMessageList: this.data.singleMessageList.slice(0, -1)
        });
      } else {
        this.setData({
          roomMessageList: this.data.roomMessageList.slice(0, -1)
        });
      }
    }
  },
  //文件上传
  _uploadMediaFile(filePath, type, res, tempFile = {}) {
    const {
      conn,
      toUserId,
      myUserId,
      activeTab,
      chatRoomId
    } = this.data;
    // 区分单聊/聊天室
    const chatType = activeTab === 'single' ? CONST.CHAT_TYPE.SINGLE : CONST.CHAT_TYPE.ROOM;
    const targetId = activeTab === 'single' ? toUserId : chatRoomId;

    const token = conn?.context?.accessToken;
    if (!token) {
      wx.showToast({
        title: "登录态失效，请重新登录",
        icon: "none"
      });
      this.setData({
        isUploading: false
      });
      wx.hideLoading();
      this._reconnectEasemob();
      return;
    }
    this.setData({
      isUploading: true
    });
    const [orgName, appName] = EASEMOB_APPKEY.split("#");
    const domain = conn.apiUrl + "/";
    const uploadUrl = `${domain}${orgName}/${appName}/chatfiles`;
    const timeout = CONST.UPLOAD_TIMEOUT[type.toUpperCase()] || 30000;
    const typeName = CONST.TYPE_NAME_MAP?.[type] || '文件';
    const loadingTitle = `${typeName}发送中...`;
    wx.showLoading({
      title: loadingTitle
    });
    wx.uploadFile({
      url: uploadUrl,
      filePath: filePath,
      name: "file",
      header: {
        Authorization: `Bearer ${token}`
      },
      timeout: timeout,
      success: (uploadRes) => {
        this._handleUploadSuccess(uploadRes, type, res, tempFile, myUserId, targetId, chatType);
      },
      fail: (err) => {
        this._handleUploadFail(err, type);
      },
      complete: () => {
        this.setData({
          isUploading: false
        });
        wx.hideLoading();
      }
    });
  },
  //封装的消息上传方法
  _handleUploadSuccess(uploadRes, type, res, tempFile, myUserId, targetId, chatType) {
    const typeName = CONST.TYPE_NAME_MAP?.[type] || '文件';
    if (type === CONST.MESSAGE_TYPE.AUDIO) {
      const durationSec = Math.ceil(this.data.recordDuration / 1000);
      console.log(`[音频上传] 上传时长${durationSec}s`);
    }
    if (uploadRes.statusCode !== 200) {
      wx.showToast({
        title: `${typeName}上传失败(${uploadRes.statusCode})`,
        icon: "none"
      });
      console.error(`${type}上传失败：`, uploadRes);
      this.setData({
        isUploading: false
      });
      wx.hideLoading();
      return;
    }
    let dataObj;
    try {
      dataObj = JSON.parse(uploadRes.data);
    } catch (e) {
      wx.showToast({
        title: `${typeName}地址解析失败`,
        icon: "none"
      });
      console.error(`解析${type}上传结果失败：`, e);
      this.setData({
        isUploading: false
      });
      wx.hideLoading();
      return;
    }
    if (!dataObj.uri || !dataObj.entities || !dataObj.entities[0]?.uuid) {
      wx.showToast({
        title: `${typeName}地址格式错误`,
        icon: "none"
      });
      console.error(`${type}上传结果格式异常：`, dataObj);
      this.setData({
        isUploading: false
      });
      wx.hideLoading();
      return;
    }
    const mediaUrl = `${dataObj.uri}/${dataObj.entities[0].uuid}`;
    const timeStr = this._getFormatTime();
    const newMsg = {
      id: Date.now(),
      content: mediaUrl,
      time: timeStr,
      from: myUserId,
      to: targetId,
      type: type,
      isSelf: true,
      chatType: chatType,
      fileName: tempFile.name || (type === CONST.MESSAGE_TYPE.VIDEO ? `video_${Date.now()}.mp4` : type === CONST.MESSAGE_TYPE.AUDIO ? `audio_${Date.now()}.mp3` : ""),
      fileSize: tempFile.size || res.fileSize || 0,
      length: type === CONST.MESSAGE_TYPE.AUDIO ? this.data.recordDuration / 1000 : res.duration || 0,
      thumbTempFilePath: res.thumbTempFilePath || ""
    };
    // 添加到对应列表
    this._addMsgToCorrespondingList(newMsg, chatType);
    this.setData({
      lastMsgId: `msg-${newMsg.id}`
    });
    const msgOption = {
      type: type,
      chatType: chatType,
      to: targetId,
      filename: newMsg.fileName,
      body: {
        url: mediaUrl,
        type: type === CONST.MESSAGE_TYPE.IMAGE ? res.tempFiles?.[0]?.type || 'image/jpeg' : type === CONST.MESSAGE_TYPE.VIDEO ? 'video/mp4' : type === CONST.MESSAGE_TYPE.AUDIO ? 'audio/mp3' : 'application/octet-stream',
        filename: newMsg.fileName,
        file_length: newMsg.fileSize,
        length: type === CONST.MESSAGE_TYPE.AUDIO ? Math.ceil(this.data.recordDuration / 1000) : res.duration || 0,
        width: res.width || 0,
        height: res.height || 0
      }
    };
    try {
      const msg = WebIM.message.create(msgOption);
      msg.from = myUserId;
      this.data.conn.send(msg).then((res) => {
        console.log(`${type}消息发送成功：`, res);
        const serverMsgId = res.id || res.serverMsgId || res.msgId || msg.id;
        const updateKey = chatType === CONST.CHAT_TYPE.SINGLE ? 'singleMessageList' : 'roomMessageList';
        const newMsgList = [...this.data[updateKey]];
        const lastMsgIndex = newMsgList.findIndex(item => item.id === newMsg.id && item.isSelf);
        if (lastMsgIndex >= 0) {
          newMsgList[lastMsgIndex].serverMsgId = serverMsgId;
          this.setData({
            [updateKey]: newMsgList
          });
        }
        wx.showToast({
          title: `${typeName}发送成功`,
          icon: "success"
        });
        this._scrollToBottom();
      }).catch((e) => {
        console.error(`${type}消息发送失败：`, e);
        wx.showToast({
          title: `${typeName}发送失败：${e.message || '网络异常'}`,
          icon: "none"
        });
        // ========== 适配：发送失败回滚对应列表 ==========
        if (chatType === CONST.CHAT_TYPE.SINGLE) {
          this.setData({
            singleMessageList: this.data.singleMessageList.slice(0, -1)
          });
        } else {
          this.setData({
            roomMessageList: this.data.roomMessageList.slice(0, -1)
          });
        }
        this.setData({
          isUploading: false
        });
      });
    } catch (e) {
      console.error(`创建${type}消息失败：`, e);
      wx.showToast({
        title: `创建${typeName}消息失败`,
        icon: "none"
      });
      // ========== 适配：创建失败回滚对应列表 ==========
      if (chatType === CONST.CHAT_TYPE.SINGLE) {
        this.setData({
          singleMessageList: this.data.singleMessageList.slice(0, -1)
        });
      } else {
        this.setData({
          roomMessageList: this.data.roomMessageList.slice(0, -1)
        });
      }
      this.setData({
        isUploading: false
      });
    }
  },
  _handleUploadFail(err, type) {
    const typeName = CONST.TYPE_NAME_MAP?.[type] || '文件';
    wx.showToast({
      title: `${typeName}上传失败：${err.errMsg}`,
      icon: "none"
    });
    console.error(`${type}上传失败：`, err);
    this.setData({
      isUploading: false
    });
    wx.hideLoading();
  },
  playVideo(e) {
    const videoUrl = e.currentTarget.dataset.url;
    if (!videoUrl) {
      wx.showToast({
        title: "视频地址无效",
        icon: "none"
      });
      return;
    }
    wx.playVideo({
      src: videoUrl,
      title: "视频播放",
      showCenterPlayBtn: true,
      showProgress: true
    });
  },
  playAudio(e) {
    const audioUrl = e.currentTarget.dataset.url;
    if (!audioUrl) {
      wx.showToast({
        title: "音频地址无效",
        icon: "none"
      });
      return;
    }
    wx.createInnerAudioContext().stop();
    const innerAudioContext = wx.createInnerAudioContext();
    innerAudioContext.src = audioUrl;
    innerAudioContext.play();
    innerAudioContext.onEnded(() => {
      innerAudioContext.destroy();
    });
    innerAudioContext.onError((err) => {
      console.error('[音频] 播放失败：', err);
      wx.showToast({
        title: `音频播放失败：${err.errMsg}`,
        icon: 'none'
      });
      innerAudioContext.destroy();
    });
  },
  openFile(e) {
    const fileUrl = e.currentTarget.dataset.url;
    const fileName = e.currentTarget.dataset.filename;
    if (!fileUrl) {
      wx.showToast({
        title: "文件地址无效",
        icon: "none"
      });
      return;
    }
    wx.showLoading({
      title: "文件加载中..."
    });
    wx.downloadFile({
      url: fileUrl,
      success: (res) => {
        wx.hideLoading();
        wx.openDocument({
          filePath: res.tempFilePath,
          fileName: fileName,
          showMenu: true,
          success: () => {
            console.log("文件打开成功");
          },
          fail: (err) => {
            wx.showToast({
              title: `文件打开失败：${err.errMsg}`,
              icon: "none"
            });
            console.error("文件打开失败：", err);
          }
        });
      },
      fail: (err) => {
        wx.hideLoading();
        wx.showToast({
          title: `文件下载失败：${err.errMsg}`,
          icon: "none"
        });
        console.error("文件下载失败：", err);
      }
    });
  },
  goBack() {
    wx.navigateBack({
      delta: 1
    });
  },
  onUnload() {
    const {
      conn
    } = this.data;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.inputDebounceTimer) {
      clearTimeout(this.inputDebounceTimer);
    }
    if (this.data.isRecording && this.recorderManager) {
      this.recorderManager.stop();
    }
    if (conn) {
      try {
        conn.removeEventHandler("chatRoomEventListener");
        conn.removeEventHandler("chatPageListener");
        // 移除聊天室监听
        if (typeof conn.removeChatRoomEventHandler === 'function') {
          conn.removeChatRoomEventHandler('chatRoomEventListener'); // 与注册的名称一致
        }
        conn.close();
        console.log("[聊天页] 环信连接已关闭");
      } catch (e) {
        console.log("[聊天页] 清理资源忽略错误：", e);
      }
    }
    this.setData({
      isUploading: false,
      isRecording: false,
      showPlusMenu: false,
      showEmojiPanel: false,
      recordTempPath: '',
      showQuitRoomModal: false, //关闭退出弹窗
      recordDuration: 0
    });
    wx.hideLoading();
  },
  onPullDownRefresh() {
    wx.stopPullDownRefresh();
    wx.showToast({
      title: "已刷新最新消息",
      icon: "none"
    });
  },
});
