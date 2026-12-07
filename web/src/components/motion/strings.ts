import { registerStrings } from '../../lib/i18n';

registerStrings({
  zh: {
    motion: {
      styles: '动画画风',
      stylesHint:
        '代码动画节点可选的画风组件库。点示范镜头在本机渲染预览（第一次要几十秒，之后直接复用）；复制代码后粘到「代码动画」节点，并选同一个画风。',
      noStyles: '没有可用的画风（代码动画模块未安装）',
      copyCode: '复制示范代码',
      copied: '已复制，粘到「代码动画」节点的场景代码里，并选同一个画风',
      badge: '代码动画',
      styleOf: '画风',
      noStyle: '不用画风',
      seconds: '时长（秒）',
      style: '画风',
      edit: '改这一场',
      editTitle: '改这一场：{{name}}',
      editOk: '保存并重新渲染',
      editHint: '只重新渲染这一场并更新成片；其他场景直接复用上次的结果。在本机渲染，不产生费用。也可以在右侧对话里让 Agent 改。',
      editSaved: '已保存，正在重新渲染这一场',
      toAi: '换成 AI 镜头',
      toCode: '换回代码动画',
      toAiTitle: '把这一场换成 AI 镜头？',
      toAiBody:
        '新建一个生视频节点接到成片的这个位置，提示词先用这一场的台词或标题，可以在画布里改。原来的代码动画节点保留在画布上，随时可以换回来。之后点「重抽」生成这一镜（云端生成，会产生费用），再重新拼成片。',
      toAiOk: '已换成 AI 镜头：点这一场的「重抽」生成视频',
      toCodeTitle: '换回代码动画？',
      toCodeBody: '把原来的代码动画节点接回成片的这个位置；AI 镜头节点保留在画布上。重新拼成片后生效。',
      toCodeOk: '已换回代码动画：重新拼成片后生效',
    },
  },
  en: {
    motion: {
      styles: 'Animation styles',
      stylesHint:
        'Style kits for the Code Animation node. Play a demo to render a preview on this machine (tens of seconds the first time, cached afterwards); copy its code into a Code Animation node and pick the same style.',
      noStyles: 'No styles available (the code animation module is not installed)',
      copyCode: 'Copy demo code',
      copied: 'Copied: paste it into a Code Animation node and pick the same style',
      badge: 'Code animation',
      styleOf: 'Style',
      noStyle: 'None',
      seconds: 'Duration (s)',
      style: 'Style',
      edit: 'Change this scene',
      editTitle: 'Change scene: {{name}}',
      editOk: 'Save and re-render',
      editHint:
        'Re-renders only this scene and updates the film; the other scenes reuse their previous render. Runs locally at no cost. You can also ask the agent in the chat panel.',
      editSaved: 'Saved: re-rendering this scene',
      toAi: 'Use an AI shot',
      toCode: 'Back to code animation',
      toAiTitle: 'Replace this scene with an AI shot?',
      toAiBody:
        'A video generation node takes this slot in the film, prompted with the scene’s line or title (edit it on the canvas). The code animation node stays on the canvas, so you can switch back. Then Re-roll this shot (cloud generation, costs money) and re-compose the film.',
      toAiOk: 'Switched to an AI shot: Re-roll this shot to generate it',
      toCodeTitle: 'Switch back to code animation?',
      toCodeBody:
        'Reconnects the original code animation node to this slot; the AI shot node stays on the canvas. Re-compose the film to apply.',
      toCodeOk: 'Switched back: re-compose the film to apply',
    },
  },
});
