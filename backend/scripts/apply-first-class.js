const fs = require('fs')
const path = require('path')
const p = path.join(__dirname, '../src/data/stations.json')
const s = JSON.parse(fs.readFileSync(p, 'utf8'))
const first = `
广安门 塘沽 秦皇岛 北京东 北京北 保定 石家庄南 邢台 邯郸 承德 沙城 石景山南 秦皇岛东 秦皇岛南 唐山 唐山南 德州 古冶 白羊墅 阳泉 衡水
蚌埠 蚌埠东 镇江 苏州西 苏州 上海西 上海南 淮南西 合肥 南京 芜湖东 何家湾 乔司 杭州 徐州西 阜阳 阜阳北 宁波 宁波北 金华 义乌
淄博 潍坊 聊城 兖州 蓝村 烟台
上饶 来舟 福州 福州南 莆田 泉州 厦门北 厦门 漳州 福州东
哈尔滨东 哈尔滨南 齐齐哈尔南 富拉尔基 三间房 大庆 大庆西 大庆东 海拉尔 满洲里 香坊 滨江 绥化 加格达奇 南岔 鹤岗 双鸭山 七台河
锦州 四平 白城 吉林 图们 通化 大成 沈阳东 梅河口 大官屯 本溪 丹东 灵山 大石桥 南关岭 大连 大连北 营口 甘井子 阜新 通辽 长春北
商丘 开封 洛阳 安阳 新乡 许昌 月山 洛阳东 南阳 长治北 晋城北 焦作北
漯河 信阳 汉西 武昌南 平顶山东 襄阳 十堰 宜昌 宜昌东 江岸 武昌东
安康东 浐灞 宝鸡东 宝鸡 绥德 铜川南
天水 兰州 银川 迎水桥 武威南 嘉峪关 颖川堡
榆次 湖东 原平 大新 太原北 太原东 口泉 太原西 门沟 介休 临汾 运城
贵阳 广元 内江 内江北 绵阳 达州 绵阳东 重庆南
岳阳北 岳阳 长沙 韶关东 龙川北 笋岗 深圳 娄底 惠阳 潮汕 汕头
南昌西 南昌 九江 新余 萍乡 向塘 鹰潭南
桂林 柳州东 湛江
包头 包头东 包头北 包头西
昆明 昆明东
拉萨 西宁
乌鲁木齐南
温州
`.trim().split(/\s+/)
const set = new Set(first)
let added = 0
for (const letter of Object.keys(s.groups || {})) {
  for (const st of s.groups[letter]) {
    if (st.grade && st.grade !== '—') continue
    if (set.has(st.name)) {
      st.grade = '一等站'
      added++
    }
  }
}
fs.writeFileSync(p, JSON.stringify(s))
let withGrade = 0
let withCity = 0
for (const letter of Object.keys(s.groups || {})) {
  for (const st of s.groups[letter]) {
    if (st.grade && st.grade !== '—') withGrade++
    if (st.city && st.city !== '—') withCity++
  }
}
console.log({ added, withGrade, withCity, zhengzhou: s.groups.Z.find((x) => x.name === '郑州') })
