// 纸片立体书：配色、尺寸、字体常量。尺寸单位都是米（真实微距尺度）。
export const FONT = '"Noto Sans CJK SC", sans-serif';

export const PP = {
  ink: '#3a2a24',          // 墨线：深棕，不用纯黑
  border: '#fffdf7',       // 剪纸白边
  edge: '#b9ad9c',         // 纸板灰边
  back: '#efe8da',         // 纸卡背面
  cream: '#fffaf0',        // 字幕字色
  cloth: '#1f5566',        // 书布
  gold: '#e0b456',         // 烫金
  pageEdge: '#efe6d2',     // 书口
  desk: '#c9a88a',         // 木桌
  red: '#e8413a',          // 跨页复现的红
  sun: '#ffd766',          // 太阳黄
  banner: '#ffcf3f',       // 招牌 / 横幅金黄
  ribbon: '#d8423a',       // 缎带红
  sketchPaper: '#f5eedc',  // 未完成页
  graphite: 'rgba(70,72,82,.45)',
};

/** 每个跨页一个主色族（旧示范片的四种，做片时可以照这个结构自己定新的） */
export const SPREADS = {
  meadow: { sky: ['#7cc6ef', '#c9ecf7', '#e8f7ee'], ground: ['#86c763', '#9fd57a'], hills: ['#b5e39a', '#a9dd8c', '#8fd06e'], shade: '#6fb553', path: '#ecd49a' },
  forest: { sky: ['#a8e0cf', '#e3f5df', '#f2f7df'], ground: ['#4f8f46', '#62a653'], back: '#8cc9a0', front: '#3f9a5c' },
  sea: { sky: ['#4fb3ea', '#bfe9fa', '#e6f8fb'], ground: ['#3a86cf', '#2e6fb3'], waves: ['#9ad8f5', '#79c3ee', '#58ade3', '#3f95d6', '#2f7fc4'], wavesDark: ['#76c2ec', '#55aee4', '#3d93d2', '#2c79bd', '#1f62a3'] },
  night: { sky: ['#131d44', '#2d3f7a', '#4a5a94'] },
  sketch: { paper: '#f5eedc', pencil: 'rgba(70,72,82,.45)' },
};

/** 书的尺寸（米）：页宽、页深、封板厚、半本页厚、下半本页面高度 */
export const BOOK = { W: 0.44, D: 0.30, PG: 0.0175 };
