// ===========================================================================
//  HAWKINS — Season 1, chaptered mission list
//
//  Structure only. Text is written here, not extracted from the APK: the
//  shipped mobile game is a 2017 pixel-art adaption whose dialogue lives in
//  LZ4-compressed Unity asset bundles, and there is essentially none of it.
//
//  What follows is an original script that follows the show's first-season
//  beats and keeps each character's voice, without reproducing episode
//  dialogue. It is deliberately broken into short missions the way an open
//  world game does it: each one is a single errand you can walk to, finish in
//  a minute or two, and then go back to wandering. Nothing is a twenty-minute
//  cutscene.
//
//  Coordinates are world metres:
//    x = tx - worldW/2,  z = ty - worldD/2
//  Every marker was checked against world3d.json with marker_check.js so it
//  does not land in a building or on the lake.
// ===========================================================================

export const HEROES = {
  mike: {
    id: 'mike', name: '麦克', full: '麦克·惠勒', scan: 'mike',
    look: { skin: 0xc9a184, hair: 0x2b211c, shirt: 0x3d6b8c, pants: 0x33383f, shoe: 0x1d1a18 },
    color: '#7fd4ff', voice: 'explain',
    blurb: '骑着单车在镇上转，谁有事都先找他。',
    home: { x: 40, z: 20 },
  },
  hopper: {
    id: 'hopper', name: '霍普', full: '吉姆·霍普', scan: 'eric',
    look: { skin: 0xb08064, hair: 0x302218, shirt: 0x44523c, pants: 0x2b2f38, shoe: 0x1a1817 },
    color: '#e8b06a', voice: 'command',
    blurb: '警长。一整晚没睡，烟没断过。',
    home: { x: -30, z: 60 },
  },
  eleven: {
    id: 'eleven', name: '十一', full: '十一', scan: 'eleven',
    look: { skin: 0xd6b795, hair: 0x584033, shirt: 0x6a4a6b, pants: 0x30343c, shoe: 0x1e1b19 },
    color: '#ff7a6b', voice: 'small',
    blurb: '话不多。左键念力（举起人或物件，再按抛出），连按两下 V 进入虚空（心灵感应）。',
    home: { x: -180, z: -110 },
  },
  nancy: {
    id: 'nancy', name: '南希', full: '南溪', scan: 'nancy',
    look: { skin: 0xd9b596, hair: 0x4a3527, shirt: 0xd8d2c8, pants: 0x5a6b8c, shoe: 0xf2f2f2 },
    color: '#ffb3c8', voice: 'small',
    blurb: '长发女孩，条纹衫牛仔短裤。风吹过来的时候，头发和衣摆都会动。',
    home: { x: -40, z: -60 },
  },
};

export const HERO_ORDER = ['mike', 'hopper', 'eleven', 'nancy'];

// ---------------------------------------------------------------------------
//  Missions
//
//  Each mission is one errand:
//    marker     where it takes place
//    hero       who the story hands control to ('' keeps the current hero)
//    objective  one line, shown in the tracker while you walk there
//    scene      what plays on arrival — short, 2-5 lines
//    type       'talk' (scene only), 'goto' (scene, then a second marker)
//    requires   mission ids that must be done first
//
//  Grouped into five story acts so the chapter-select screen stays readable.
// ---------------------------------------------------------------------------
export const MISSIONS = [
  // ---------------- 序章：从外面锁 ----------------
  // 独立关卡（prologue.js）：霍金斯实验室观察层 → 维修门 → 西南围栏 → 公路涵洞
  {
    id: 'm00', act: '序章 · 从外面锁', title: '逃出实验室', hero: 'eleven', prologue: true,
    marker: { x: 162, z: -78, label: '霍金斯实验室' },
    objective: '结束试验，逃出实验室',
    requires: [],
    scene: [],
  },
  // ---------------- 第一幕：失踪 ----------------
  {
    id: 'm01', act: '第一幕 · 失踪', title: '地牢之后', hero: 'mike', act1: true,
    marker: { x: -234, z: -140, label: '米尔克伍德' },
    objective: '陪威尔骑到白牌岔口，看着他拐进米尔克伍德林道',
    requires: ['m00'],
    scene: [
      { who: '', text: '1983 年 11 月 6 日，晚上八点四十五。惠勒家地下室。' },
      { who: '麦克', text: '它没有脸。威尔，你的回合。' },
      { who: '威尔', text: '点数不够。它抓到我了。' },
      { who: '麦克', text: '只是个游戏。我陪你骑到白牌。' },
    ],
  },
  {
    id: 'm02', act: '第一幕 · 失踪', title: '最后一通电话', hero: 'mike', act1: true,
    marker: { x: -67, z: -113, label: '拜尔斯家' },
    objective: '敲开拜尔斯家的门，帮乔伊斯把威尔的路线报给警局',
    requires: ['m01'],
    scene: [
      { who: '乔伊斯', text: '他答应九点零五前进门。钥匙他带着。' },
      { who: '', text: '门后挂着书包。鞋垫是干的。' },
      { who: '麦克', text: '他在白牌拐的，往北。我看着他拐的。' },
      { who: '乔伊斯', text: '六分钟的路。他没骑完。' },
    ],
  },
  {
    id: 'm03', act: '第一幕 · 失踪', title: '警长', hero: 'hopper', act1: true,
    marker: { x: -30, z: 60, label: '霍金斯警局' },
    objective: '问清口供，在地图上分派搜索，开车去白牌',
    requires: ['m02'],
    scene: [
      { who: '霍普', text: '从转弯那儿说。你是看见他进去，还是听他说要进去？' },
      { who: '麦克', text: '看见的。他过了白牌才踩踏板。' },
      { who: '麦克', text: '车铃上缠着黄胶带。' },
      { who: '霍普', text: '看见这个颜色，我打电话。' },
    ],
  },
  {
    id: 'm04', act: '第一幕 · 失踪', title: '沟里的单车', hero: 'hopper', act1: true,
    marker: { x: -212, z: -158, label: '林道' },
    objective: '沿白牌往北的路肩找到单车，拍三张入册照片',
    requires: ['m03'],
    scene: [
      { who: '', text: '雨夜。白牌往北的沟里，一点红色反光。' },
      { who: '霍普', text: '车是滑下去的。人下了车，脚印离开路面。' },
      { who: '霍普', text: '知道方向。还不知道为什么。' },
    ],
  },
  {
    id: 'm05', act: '第一幕 · 失踪', title: '两米高的刮痕', hero: 'hopper', act1: true,
    marker: { x: -196, z: -176, label: '林深处' },
    objective: '循着鞋印进林子，拍下刮痕，标出踪迹断点',
    requires: ['m04'],
    scene: [
      { who: '', text: '鞋印从走变成了跑。' },
      { who: '霍普', text: '四道。最高快两米。没看见第二套脚印。' },
      { who: '霍普', text: '天一亮，从外围往里收。' },
    ],
  },

  // ---------------- 第二幕：灯墙 ----------------
  {
    id: 'm06', act: '第二幕 · 灯墙', title: '墙里的声音', hero: 'mike',
    marker: { x: -67, z: -113, label: '拜尔斯家' },
    objective: '回拜尔斯家，乔伊斯在墙上搭了东西',
    requires: ['m05'],
    scene: [
      { who: '乔伊斯', text: '他跟我说话了。从墙里面。' },
      { who: '麦克', text: '墙上？' },
      { who: '乔伊斯', text: '我自己搭的。灯串，字母表，录音机。' },
    ],
  },
  {
    id: 'm07', act: '第二幕 · 灯墙', title: 'RUN', hero: 'mike',
    marker: { x: -70, z: -108, label: '拜尔斯家 · 灯墙' },
    objective: '站到灯墙前面等着',
    requires: ['m06'],
    scene: [
      { who: '', text: '灯串一个接一个地亮起来，从 C 到 A 到 T。' },
      { who: '乔伊斯', text: '你看，他拼出来了。' },
      { who: '', text: '字母乱跳了一阵，最后停在一个词上。' },
      { who: '威尔', text: 'RUN.' },
    ],
  },
  {
    id: 'm08', act: '第二幕 · 灯墙', title: '霍普不信', hero: 'hopper',
    marker: { x: -30, z: 60, label: '霍金斯警局' },
    objective: '回警局，霍普得听听这个',
    requires: ['m07'],
    scene: [
      { who: '霍普', text: '灯亮了。灯是电，电会短路。' },
      { who: '乔伊斯', text: '他拼出了「跑」，霍普。' },
      { who: '霍普', text: '我去找州警。你把灯拆了，我来跟人说。' },
    ],
  },
  {
    id: 'm09', act: '第二幕 · 灯墙', title: '州警', hero: 'hopper',
    marker: { x: -120, z: -60, label: '州界路口' },
    objective: '去州界路口和州警会合',
    requires: ['m08'],
    scene: [
      { who: '', text: '州警来了两个人，翻了半小时，什么也没找到。' },
      { who: '州警', text: '警长，孩子跑了。这种事一个月三起。' },
      { who: '霍普', text: '他不是跑了。' },
    ],
  },

  // ---------------- 第三幕：十一 ----------------
  {
    id: 'm10', act: '第三幕 · 十一', title: '雨里的女孩', hero: 'mike',
    marker: { x: 120, z: -40, label: '树林边' },
    objective: '镇上出现了一个剃头的女孩',
    requires: ['m09'],
    scene: [
      { who: '', text: '雨下了三天。她在树林边上站着，什么都没穿。' },
      { who: '麦克', text: '你没事吧？' },
      { who: '十一', text: '…' },
      { who: '麦克', text: '你叫什么名字？' },
      { who: '十一', text: '十一。' },
    ],
  },
  {
    id: 'm11', act: '第三幕 · 十一', title: '地下室', hero: 'mike',
    marker: { x: 44, z: 24, label: '惠勒家' },
    objective: '把她带回地下室，别让人看见',
    requires: ['m10'],
    scene: [
      { who: '麦克', text: '这里有吃的，有毯子。你先待在这儿。' },
      { who: '十一', text: '…坏人会来。' },
      { who: '麦克', text: '什么坏人？' },
      { who: '十一', text: '实验室。' },
    ],
  },
  {
    id: 'm12', act: '第三幕 · 十一', title: '门自己开了', hero: 'eleven',
    marker: { x: 44, z: 24, label: '惠勒家地下室' },
    objective: '试着用十一，把门打开',
    requires: ['m11'],
    scene: [
      { who: '', text: '门锁着。她没有起身。' },
      { who: '', text: '门闩自己滑开了。' },
      { who: '麦克', text: '…你刚才是怎么做到的？' },
      { who: '十一', text: '我不知道。' },
    ],
  },
  {
    id: 'm13', act: '第三幕 · 十一', title: '朋友', hero: 'eleven',
    marker: { x: 150, z: -60, label: '实验室外围' },
    objective: '走到实验室围栏外，十一知道那个地方',
    requires: ['m12'],
    scene: [
      { who: '十一', text: '我住过里面。' },
      { who: '麦克', text: '那不是化工厂吗？' },
      { who: '十一', text: '不是。' },
      { who: '十一', text: '里面有门。门后面有东西。' },
    ],
  },
  {
    id: 'm14', act: '第三幕 · 十一', title: '围栏缺口', hero: 'eleven',
    marker: { x: 162, z: -78, label: '西南围栏' },
    objective: '顺着围栏找到缺口',
    requires: ['m13'],
    scene: [
      { who: '', text: '围栏有一处被剪开，边缘是新的。' },
      { who: '十一', text: '我就是从这里出来的。' },
      { who: '麦克', text: '那我们也能进去。' },
    ],
  },

  // ---------------- 第四幕：颠倒世界 ----------------
  {
    id: 'm15', act: '第四幕 · 颠倒世界', title: '芭芭拉', hero: 'mike',
    marker: { x: 64, z: 30, label: '霍金斯中学' },
    objective: '南希在找芭芭拉',
    requires: ['m14'],
    scene: [
      { who: '南希', text: '芭芭拉昨晚说去加油，然后就没回来。' },
      { who: '南希', text: '她从来不会不打招呼就走。' },
      { who: '麦克', text: '她可能跟威尔一样。' },
    ],
  },
  {
    id: 'm16', act: '第四幕 · 颠倒世界', title: '泳池边', hero: 'mike',
    marker: { x: 58, z: 46, label: '泳池' },
    objective: '去泳池边找芭芭拉留下的东西',
    requires: ['m15'],
    scene: [
      { who: '', text: '泳池边有一副眼镜。' },
      { who: '', text: '旁边草地上有一道拖痕，一直延伸到树林。' },
    ],
  },
  {
    id: 'm17', act: '第四幕 · 颠倒世界', title: '颠倒世界', hero: 'eleven',
    marker: { x: 64, z: 30, label: '中学体育馆' },
    objective: '让十一看看芭芭拉在哪',
    requires: ['m16'],
    scene: [
      { who: '十一', text: '她不在这个世界。' },
      { who: '南希', text: '那她在哪？' },
      { who: '十一', text: '颠倒世界。' },
      { who: '', text: '收音机开始啸叫，灯泡全灭了。' },
    ],
  },
  {
    id: 'm18', act: '第四幕 · 颠倒世界', title: '树上的东西', hero: 'hopper',
    marker: { x: 100, z: 114, label: '采石场' },
    objective: '采石场又出现了尸体',
    requires: ['m17'],
    scene: [
      { who: '霍普', text: '他们说是威尔。' },
      { who: '麦克', text: '那不是他。' },
      { who: '霍普', text: '我知道不是。' },
      { who: '霍普', text: '但全镇都信了。' },
    ],
  },
  {
    id: 'm19', act: '第四幕 · 颠倒世界', title: '解剖室', hero: 'hopper',
    marker: { x: 108, z: 126, label: '殡仪馆' },
    objective: '潜进殡仪馆看那具尸体',
    requires: ['m18'],
    scene: [
      { who: '', text: '尸体是假的。棉花和石膏。' },
      { who: '霍普', text: '实验室。他们拿假尸体堵住所有人的嘴。' },
    ],
  },
  {
    id: 'm20', act: '第四幕 · 颠倒世界', title: '排水渠', hero: 'hopper',
    marker: { x: 190, z: -160, label: '排水渠' },
    objective: '顺着排水渠摸进实验室',
    requires: ['m19'],
    scene: [
      { who: '', text: '水是热的。' },
      { who: '霍普', text: '这底下有东西在跑。' },
    ],
  },

  // ---------------- 第五幕：门 ----------------
  {
    id: 'm21', act: '第五幕 · 门', title: '地下三层', hero: 'hopper',
    marker: { x: 196, z: -148, label: '实验室地下' },
    objective: '在实验室里找威尔',
    requires: ['m20'],
    scene: [
      { who: '', text: '走廊尽头有一扇门，门缝里透红光。' },
      { who: '霍普', text: '他们到底在这儿造了什么。' },
    ],
  },
  {
    id: 'm22', act: '第五幕 · 门', title: '被抓', hero: 'hopper',
    marker: { x: 204, z: -140, label: '安全区' },
    objective: '躲开巡逻，走到安全区',
    requires: ['m21'],
    scene: [
      { who: '', text: '警报响了。三支手电同时照过来。' },
      { who: '霍普', text: '别动，我是警长。' },
      { who: '', text: '他们没停。' },
    ],
  },
  {
    id: 'm23', act: '第五幕 · 门', title: '十一来了', hero: 'eleven',
    marker: { x: 240, z: -200, label: '主楼' },
    objective: '霍普被关在主楼，十一得去救他',
    requires: ['m22'],
    scene: [
      { who: '', text: '她走进大厅，四个守卫挡在前面。' },
      { who: '十一', text: '让开。' },
      { who: '', text: '他们没让开。' },
      { who: '', text: '然后他们的鼻子同时开始流血。' },
    ],
  },
  {
    id: 'm24', act: '第五幕 · 门', title: '开门', hero: 'eleven',
    marker: { x: 232, z: -190, label: '禁闭室' },
    objective: '打开霍普的牢门',
    requires: ['m23'],
    scene: [
      { who: '霍普', text: '孩子，你撑得住吗？' },
      { who: '十一', text: '…开门。' },
      { who: '', text: '门在她面前折了进去。' },
    ],
  },
  {
    id: 'm25', act: '第五幕 · 门', title: '他们知道她', hero: 'hopper',
    marker: { x: 226, z: -186, label: '走廊' },
    objective: '听霍普说完他知道的事',
    requires: ['m24'],
    scene: [
      { who: '霍普', text: '他们管她叫「十一号实验体」。' },
      { who: '霍普', text: '她妈也在里面。她妈在找她找了七年。' },
      { who: '麦克', text: '那她不是怪物。' },
      { who: '霍普', text: '对。怪物在门那一边。' },
    ],
  },
  {
    id: 'm26', act: '第五幕 · 门', title: '回家', hero: 'mike',
    marker: { x: 44, z: 24, label: '惠勒家' },
    objective: '把十一带回家，她需要休息',
    requires: ['m25'],
    scene: [
      { who: '十一', text: '我累了。' },
      { who: '麦克', text: '那就睡。我守夜。' },
      { who: '十一', text: '…朋友？' },
      { who: '麦克', text: '朋友。' },
    ],
  },
  {
    id: 'm27', act: '第五幕 · 门', title: '她看见了', hero: 'eleven',
    marker: { x: 60, z: 60, label: '静水边' },
    objective: '让十一在静水里看一次',
    requires: ['m26'],
    scene: [
      { who: '', text: '收音机进水了，噪声变成一个频率。' },
      { who: '十一', text: '我看见他了。' },
      { who: '麦克', text: '威尔？他还活着？' },
      { who: '十一', text: '在墙里。在门的另一边。' },
    ],
  },
  {
    id: 'm28', act: '第五幕 · 门', title: '值夜班', hero: 'hopper',
    marker: { x: -30, z: 60, label: '警局' },
    objective: '回警局值夜班，路上别出事',
    requires: ['m27'],
    scene: [
      { who: '霍普', text: '今晚全镇都有人守着。' },
      { who: '霍普', text: '如果他们真从门里出来，警察没子弹打那种东西。' },
    ],
  },
  {
    id: 'm29', act: '第五幕 · 门', title: '南瓜地', hero: 'hopper',
    marker: { x: 20, z: 100, label: '南瓜地' },
    objective: '去南瓜地看看那些被翻出来的洞',
    requires: ['m28'],
    scene: [
      { who: '', text: '整片南瓜地被翻过，土下面全是洞。' },
      { who: '霍普', text: '它们在挖。' },
      { who: '霍普', text: '它们想从下面上来。' },
    ],
  },
  {
    id: 'm30', act: '第五幕 · 门', title: '实验体', hero: 'hopper',
    marker: { x: 30, z: 108, label: '地窖' },
    objective: '顺着洞下到地窖',
    requires: ['m29'],
    scene: [
      { who: '', text: '地窖里有什么东西在呼吸。' },
      { who: '', text: '它没有眼睛。它朝他转过来。' },
      { who: '霍普', text: '…跑。' },
    ],
  },
  {
    id: 'm31', act: '第五幕 · 门', title: '止血', hero: 'hopper',
    marker: { x: -30, z: 60, label: '警局' },
    objective: '带着伤回警局',
    requires: ['m30'],
    scene: [
      { who: '霍普', text: '它抓了我一下。就一下。' },
      { who: '', text: '绷带已经全红了。' },
      { who: '霍普', text: '这不是熊干的。' },
    ],
  },
  {
    id: 'm32', act: '第五幕 · 门', title: '烧掉它', hero: 'hopper',
    marker: { x: 30, z: 108, label: '地窖' },
    objective: '回地窖，这次带上汽油',
    requires: ['m31'],
    scene: [
      { who: '', text: '汽油浇下去的时候，它还在动。' },
      { who: '霍普', text: '回你的世界去。' },
      { who: '', text: '火把整条地道都点着了。' },
    ],
  },
  {
    id: 'm33', act: '第五幕 · 门', title: '芭芭拉的父亲', hero: 'hopper',
    marker: { x: -60, z: -40, label: '霍兰德家' },
    objective: '去告诉霍兰德先生真相',
    requires: ['m32'],
    scene: [
      { who: '霍兰德', text: '你找到她了？' },
      { who: '霍普', text: '找到了。她回不来了。' },
      { who: '霍兰德', text: '那实验室呢？他们知道吗？' },
      { who: '霍普', text: '他们知道。他们一直知道。' },
    ],
  },
  // m33a–m33e：南希 / 乔纳森线（关卡在 lv-m33a-m34.js，对白都在关卡里；这里同 m00 不编 scene）
  {
    id: 'm33a', act: '第五幕 · 门', title: '封口款', hero: 'nancy',
    marker: { x: 170, z: -39, label: '霍金斯镇银行' },
    objective: '在银行营业厅比对箱号、夺下封口款，钱箱交给乔纳森、拿到账页，警报响后退回车上',
    requires: ['m33'],
    scene: [],
  },
  {
    id: 'm33b', act: '第五幕 · 门', title: '甩掉警察', hero: 'nancy',
    marker: { x: 170, z: 59, label: '商业街' },
    objective: '开车甩掉追来的警察，躲开巡逻车的搜索，直到警星归零',
    requires: ['m33a'],
    scene: [],
  },
  {
    id: 'm33c', act: '第五幕 · 门', title: '武装国度', hero: 'nancy',
    marker: { x: 284, z: -21, label: '武装国度' },
    objective: '在武装国度买齐装备，普通箱装上车，RPG 和弹药存进体育馆外的设备间，再去电影院招牌',
    requires: ['m33b'],
    scene: [],
  },
  {
    id: 'm33d', act: '第五幕 · 门', title: '取回装备箱', hero: 'nancy',
    marker: { x: -24, z: 66, label: '霍金斯警局' },
    objective: '影院外冲突后去警局讯问桌，再穿过体育馆走廊，回警局取回原箱和灭火器',
    requires: ['m33c'],
    scene: [],
  },
  {
    id: 'm33e', act: '第五幕 · 门', title: '巴勒帮', hero: 'nancy',
    marker: { x: -38, z: 52, label: '警局后巷' },
    objective: '在后巷堵住巴勒帮，货场追车，道口交火后回体育馆',
    requires: ['m33d'],
    scene: [],
  },
  {
    id: 'm34', act: '第五幕 · 门', title: '奥威尔', hero: 'hopper',
    marker: { x: 176, z: -120, label: '实验室正门' },
    objective: '去找实验室的负责人对质',
    requires: ['m33e'],
    scene: [
      { who: '布伦纳', text: '警长，你手上有几份文件，我有整座设施。' },
      { who: '霍普', text: '你抓了一个孩子。' },
      { who: '布伦纳', text: '我救了一个孩子。' },
    ],
  },
  {
    id: 'm35', act: '第五幕 · 门', title: '交易', hero: 'hopper',
    marker: { x: 186, z: -130, label: '实验室侧门' },
    objective: '把知道的告诉能帮忙的人',
    requires: ['m34'],
    scene: [
      { who: '霍普', text: '我能给你一条进实验室的路。' },
      { who: '南希', text: '我要进去。' },
      { who: '霍普', text: '不行。' },
      { who: '南希', text: '我最好的朋友在那里。' },
    ],
  },
  {
    id: 'm36', act: '第五幕 · 门', title: '体育馆', hero: 'mike',
    marker: { x: 210, z: 90, label: '中学体育馆' },
    objective: '所有人到体育馆集合',
    requires: ['m35'],
    scene: [
      { who: '麦克', text: '计划很简单。把它引出来，然后关上那扇门。' },
      { who: '十一', text: '门要我来关。' },
      { who: '麦克', text: '太危险了。' },
      { who: '十一', text: '我知道。' },
    ],
  },
  {
    id: 'm37', act: '第五幕 · 门', title: '诱饵', hero: 'mike',
    marker: { x: 216, z: 100, label: '体育馆后场' },
    objective: '把诱饵布好',
    requires: ['m36'],
    scene: [
      { who: '', text: '血包绑在柱子上，灯全关了。' },
      { who: '麦克', text: '它会从北边进。我们只有一次机会。' },
    ],
  },
  {
    id: 'm38', act: '第五幕 · 门', title: '决斗', hero: 'eleven',
    marker: { x: 222, z: 96, label: '体育馆中庭' },
    objective: '十一必须撑住',
    requires: ['m37'],
    scene: [
      { who: '', text: '它撞开门的时候，天花板掉了一半。' },
      { who: '十一', text: '走开。' },
      { who: '', text: '她的鼻子在流血，但它被钉在了半空。' },
    ],
  },
  {
    id: 'm39', act: '第五幕 · 门', title: '关门', hero: 'eleven',
    marker: { x: 228, z: 92, label: '门' },
    objective: '把门关上',
    requires: ['m38'],
    scene: [
      { who: '十一', text: '再见，麦克。' },
      { who: '麦克', text: '十一——' },
      { who: '', text: '门合上了。' },
      { who: '', text: '她不在体育馆里了。' },
    ],
  },
  {
    id: 'm40', act: '第五幕 · 门', title: '一个月后', hero: 'mike',
    marker: { x: 44, z: 24, label: '惠勒家' },
    objective: '回家，过一个普通的圣诞',
    requires: ['m39'],
    scene: [
      { who: '', text: '一个月后。镇上把威尔从医院接了回来。' },
      { who: '威尔', text: '我记得的不多。就一些光。' },
      { who: '麦克', text: '那就够了。' },
    ],
  },
  {
    id: 'm41', act: '第五幕 · 门', title: '树林里的箱子', hero: 'hopper',
    marker: { x: -240, z: -150, label: '米尔克伍德' },
    objective: '去米尔克伍德，霍普有东西要放进去',
    requires: ['m40'],
    scene: [
      { who: '', text: '木箱里放着一个保鲜盒，里面是华夫饼。' },
      { who: '霍普', text: '每周一次。她要是出来了，会饿。' },
    ],
  },
  {
    id: 'm42', act: '第五幕 · 门', title: '雪', hero: 'eleven',
    marker: { x: 44, z: 24, label: '惠勒家地下室' },
    objective: '回到地下室',
    requires: ['m41'],
    scene: [
      { who: '', text: '地下室的灯自己亮了。' },
      { who: '', text: '桌上多了一个人形的雪印。' },
      { who: '十一', text: '……' },
      { who: '', text: '第一季 · 完' },
    ],
  },
];

// Acts, derived so the chapter screen does not have a second hand-maintained
// list to drift out of sync with the missions.
export const ACTS = [...new Set(MISSIONS.map(m => m.act))];

export function missionById(id) {
  return MISSIONS.find(m => m.id === id) || null;
}

// A mission unlocks when everything it requires is done. Missions with no
// requirements are open from the start, which is what makes the early game a
// choice between three heroes' threads rather than a single corridor.
// 暂时不限制解锁：每个任务都能直接选（ALL_UNLOCKED = false 恢复按 requires 解锁）
export const ALL_UNLOCKED = true;
export function missionUnlocked(m, done) {
  return ALL_UNLOCKED || m.requires.every(id => done.has(id));
}

// The next thing to do: the first unlocked, unfinished mission.
export function nextMission(done) {
  return MISSIONS.find(m => !done.has(m.id) && missionUnlocked(m, done)) || null;
}

// Open missions, for the map screen: everything the player could start now.
export function availableMissions(done) {
  return MISSIONS.filter(m => !done.has(m.id) && missionUnlocked(m, done));
}
