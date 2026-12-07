// 素材库模型 m01：四缸直列汽油发动机（model.js、asset.json 原样从素材库复制，不改）
// @ts-ignore 素材库的工厂函数是 JS
import { createInlineFourEngineModel } from "./model.js";
import card from "./asset";
import { defineAsset } from "../../../../kit/blueprint";

export const M01 = defineAsset("m01", createInlineFourEngineModel, card);
