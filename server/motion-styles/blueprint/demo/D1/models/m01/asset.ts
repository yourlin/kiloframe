// The library card of model m01 (was asset.json)
const card = {
 "confidence": {
  "内部零件": "中",
  "整体布局": "高",
  "正面进气侧": "中",
  "背面排气侧": "中"
 },
 "factory": "createInlineFourEngineModel",
 "forward": "+Z",
 "limits": [
  "没有参考照片，外形按通用 DOHC 16 气门直列四缸发动机推测，不对应具体车型",
  "内部零件为示意简化：没有气门、气门弹簧、主轴承盖、机油泵和水泵",
  "活塞连杆按 1、4 缸上止点、2、3 缸下止点的静止位置建模；做运转动画时连杆摆角需另行驱动",
  "缸体、缸盖表面细节较少，金属铸造纹理用材质近似"
 ],
 "name": "四缸直列汽油发动机教学模型",
 "parts": [
  {
   "id": "intake-manifold",
   "name": "进气歧管",
   "note": "第1步沿 +Z 拆出"
  },
  {
   "id": "exhaust-manifold",
   "name": "排气歧管",
   "note": "第1步沿 -Z 拆出"
  },
  {
   "id": "valve-cover",
   "name": "气门室盖",
   "note": "第2步向上拆出，含点火线圈和加油盖"
  },
  {
   "id": "timing-cover",
   "name": "正时皮带罩",
   "note": "第3步沿 -X 拆出"
  },
  {
   "id": "timing-belt",
   "name": "正时皮带",
   "note": "第3步沿 -X 拆出，含张紧轮"
  },
  {
   "id": "camshaft-intake",
   "name": "进气凸轮轴",
   "note": "轴心 (0,0.51,0.045)，可绕 X 轴旋转（曲轴转速的一半）；第4步向上拆出"
  },
  {
   "id": "camshaft-exhaust",
   "name": "排气凸轮轴",
   "note": "轴心 (0,0.51,-0.045)，可绕 X 轴旋转；第4步向上拆出"
  },
  {
   "id": "cylinder-head",
   "name": "缸盖",
   "note": "第5步向上拆出，含缸垫"
  },
  {
   "id": "oil-pan",
   "name": "油底壳",
   "note": "第6步向下拆出"
  },
  {
   "id": "rod-cap-1",
   "name": "1缸连杆盖",
   "note": "第7步向下拆出"
  },
  {
   "id": "rod-cap-2",
   "name": "2缸连杆盖",
   "note": "第7步向下拆出"
  },
  {
   "id": "rod-cap-3",
   "name": "3缸连杆盖",
   "note": "第7步向下拆出"
  },
  {
   "id": "rod-cap-4",
   "name": "4缸连杆盖",
   "note": "第7步向下拆出"
  },
  {
   "id": "piston-1",
   "name": "1缸活塞连杆",
   "note": "原点在活塞销，上止点位置；第7步从缸孔向上抽出"
  },
  {
   "id": "piston-2",
   "name": "2缸活塞连杆",
   "note": "原点在活塞销，下止点位置；第7步向上抽出"
  },
  {
   "id": "piston-3",
   "name": "3缸活塞连杆",
   "note": "原点在活塞销，下止点位置；第7步向上抽出"
  },
  {
   "id": "piston-4",
   "name": "4缸活塞连杆",
   "note": "原点在活塞销，上止点位置；第7步向上抽出"
  },
  {
   "id": "crankshaft",
   "name": "曲轴",
   "note": "轴心 (0,0.17,0)，绕 X 轴旋转；第8步向下拆出"
  },
  {
   "id": "flywheel",
   "name": "飞轮",
   "note": "轴心 (0.212,0.17,0)，绕 X 轴旋转，随曲轴同转；第8步向 +X 并向下拆出"
  }
 ],
 "recommendedShots": [
  "35 度前斜侧俯视展示整机：线圈、进气歧管、正时罩一次看全",
  "背面平视展示四合一排气歧管",
  "按 8 步依次播放拆解：先歧管、气门室盖、正时罩，再凸轮轴、缸盖，最后油底壳、活塞连杆和曲轴",
  "拆开后镜头从侧面慢推，讲解活塞—连杆—曲轴的传动关系",
  "飞轮端特写齿圈"
 ],
 "size": [
  0.5,
  0.63,
  0.55
 ],
 "summary": "银灰铝合金四缸直列发动机：顶部四个点火线圈，正面深灰进气歧管和稳压腔，背面铸铁四合一排气歧管，一端黑色正时皮带罩，另一端带齿圈飞轮，可按维修顺序拆成 8 步。",
 "tags": [
  "发动机",
  "汽车",
  "教学",
  "机械结构",
  "铝合金",
  "银灰"
 ],
 "units": "m",
 "up": "+Y",
 "explode": {
  "steps": [
   {
    "label": "拆进气歧管和排气歧管",
    "parts": [
     "intake-manifold",
     "exhaust-manifold"
    ]
   },
   {
    "label": "拆气门室盖",
    "parts": [
     "valve-cover"
    ]
   },
   {
    "label": "拆正时皮带罩和正时皮带",
    "parts": [
     "timing-cover",
     "timing-belt"
    ]
   },
   {
    "label": "拆凸轮轴",
    "parts": [
     "camshaft-intake",
     "camshaft-exhaust"
    ]
   },
   {
    "label": "拆缸盖",
    "parts": [
     "cylinder-head"
    ]
   },
   {
    "label": "拆油底壳",
    "parts": [
     "oil-pan"
    ]
   },
   {
    "label": "拆连杆盖，抽出活塞连杆",
    "parts": [
     "rod-cap-1",
     "rod-cap-2",
     "rod-cap-3",
     "rod-cap-4",
     "piston-1",
     "piston-2",
     "piston-3",
     "piston-4"
    ]
   },
   {
    "label": "拆曲轴和飞轮",
    "parts": [
     "crankshaft",
     "flywheel"
    ]
   }
  ]
 }
} as const;
export default card;
