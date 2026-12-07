import { NODE_TYPE_MAP } from '@kiloframe/shared';
import { pick } from '../../lib/i18n';

const L = (zh: string, en: string) => ({ zh, en });

export type ToolGroup = 'video' | 'image' | 'audio' | 'text' | 'utils';
/** A tool in "All tools": creates a node of `type`; with a node selected, wires its output to `port` (if omitted, a compatible input is found automatically) */
export interface CanvasTool {
  id: string;
  group: ToolGroup;
  type: string;
  label: { zh: string; en: string };
  params?: Record<string, unknown>;
  port?: string;
}
export const TOOL_GROUPS: ToolGroup[] = ['video', 'image', 'audio', 'text', 'utils'];
export const TOOLS: CanvasTool[] = [
  // Video editing
  { id: 'v-upscale', group: 'video', type: 'video.upscale', label: L('视频高清（超分）', 'Upscale video') },
  { id: 'v-lipsync', group: 'video', type: 'video.lipsync', label: L('对口型', 'Lip-sync'), port: 'video' },
  { id: 'v-extend', group: 'video', type: 'video.extend', label: L('视频续写', 'Extend video') },
  { id: 'v-first', group: 'video', type: 'video.frame', label: L('截首帧', 'First frame'), params: { at: 'first' } },
  { id: 'v-last', group: 'video', type: 'video.frame', label: L('截尾帧', 'Last frame'), params: { at: 'last' } },
  { id: 'v-trim', group: 'video', type: 'video.trim', label: L('片段截取', 'Trim') },
  { id: 'v-compose', group: 'video', type: 'edit.compose', label: L('成片拼接', 'Compose'), port: 'clip_1' },
  { id: 'v-asr', group: 'video', type: 'audio.transcribe', label: L('识别字幕', 'Subtitles'), port: 'video' },
  {
    id: 'v-t2v',
    group: 'video',
    type: 'video.generate',
    label: L('文生视频', 'Text → video'),
    params: { task: 't2va' },
    port: 'prompt',
  },
  { id: 'v-wan', group: 'video', type: 'video.wan', label: L('Wan2.2 生视频', 'Wan2.2 video') },
  // Image editing
  { id: 'i-edit', group: 'image', type: 'image.generate', label: L('编辑图片', 'Edit image'), port: 'image' },
  { id: 'i-upscale', group: 'image', type: 'image.upscale', label: L('图片高清（超分）', 'Upscale image') },
  { id: 'i-cutout', group: 'image', type: 'image.cutout', label: L('抠图', 'Cut out') },
  { id: 'i-outpaint', group: 'image', type: 'image.outpaint', label: L('扩图', 'Outpaint') },
  { id: 'i-grid', group: 'image', type: 'image.grid_split', label: L('宫格切分', 'Split grid') },
  {
    id: 'i-erase',
    group: 'image',
    type: 'image.generate',
    label: L('擦除', 'Erase'),
    port: 'image',
    // Getter so the default prompt follows the current UI language
    get params() {
      return {
        prompt: pick({
          zh: '移除画面中的【要擦除的东西】，用周围的背景自然补全，其余内容保持完全不变',
          en: 'Remove [the thing to erase] from the image, fill the area naturally with the surrounding background, and keep everything else exactly the same',
        }),
      };
    },
  },
  {
    id: 'i-first',
    group: 'image',
    type: 'video.generate',
    label: L('首帧生视频', 'Animate (first frame)'),
    params: { task: 'fl2va' },
    port: 'first_frame',
  },
  {
    id: 'i-ref',
    group: 'image',
    type: 'video.generate',
    label: L('参考生视频', 'Video from reference'),
    params: { task: 'ref2va' },
    port: 'ref_image',
  },
  { id: 'i-avatar', group: 'image', type: 'video.avatar', label: L('数字人', 'Digital human'), port: 'image' },
  { id: 'i-char', group: 'image', type: 'character.attach', label: L('存入角色', 'Save to character') },
  // Audio editing
  { id: 'a-tts', group: 'audio', type: 'audio.tts', label: L('文字配音', 'Text to speech'), port: 'text' },
  { id: 'a-song', group: 'audio', type: 'music.generate', label: L('生成歌曲', 'Make a song') },
  { id: 'a-sep', group: 'audio', type: 'audio.separate', label: L('人声分离', 'Separate stems') },
  { id: 'a-asr', group: 'audio', type: 'audio.transcribe', label: L('语音识别', 'Transcribe'), port: 'audio' },
  { id: 'a-lipsync', group: 'audio', type: 'video.lipsync', label: L('给视频对口型', 'Lip-sync a video'), port: 'audio' },
  // Text & Agent
  { id: 't-storyboard', group: 'text', type: 'agent.storyboard', label: L('分镜脚本', 'Storyboard') },
  { id: 't-director', group: 'text', type: 'agent.video_director', label: L('视频导演提示词', 'Video director') },
  { id: 't-imgprompt', group: 'text', type: 'agent.image_prompt', label: L('画面描述', 'Image prompt') },
  { id: 't-lyrics', group: 'text', type: 'agent.lyrics', label: L('写歌词', 'Lyricist') },
  { id: 't-style', group: 'text', type: 'agent.style', label: L('写曲风', 'Music style') },
  { id: 't-template', group: 'text', type: 'text.template', label: L('文本模板', 'Template') },
  // Utilities
  { id: 'u-char', group: 'utils', type: 'input.character', label: L('角色', 'Character') },
  { id: 'u-seed', group: 'utils', type: 'input.seed', label: L('种子', 'Seed') },
  { id: 'u-review', group: 'utils', type: 'human.review', label: L('人工审核', 'Human review') },
  { id: 'u-qc', group: 'utils', type: 'quality.check', label: L('质量检查', 'Quality check') },
  { id: 'u-save', group: 'utils', type: 'output.save', label: L('保存作品', 'Save to library') },
  { id: 'u-text', group: 'utils', type: 'output.text', label: L('查看文本', 'Show text') },
].filter((t) => NODE_TYPE_MAP[t.type]) as CanvasTool[];
export const TOOL_MAP = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
