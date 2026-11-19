/**
 * 品牌口径唯一来源（2026-11-18 定名「慢慢记」）
 *
 * 改名字时按以下清单走一遍，避免全站残留：
 *  1. 本文件的 NAME / LINE / SLOGAN
 *     头图导航行只显示 NAME，内容区首行显示 SLOGAN；SAGE 是 Sage Dawn 设计系统的
 *     内部代号，不是产品名的一部分，不出现在任何用户可见界面
 *  2. app.json、pages/index/index.json 的 navigationBarTitleText
 *     （JSON 静态配置无法引用 JS，必须手工同步）
 *  3. sitemap.json 的 desc、project.config.json 的 description
 *  4. README.md / docs/design-preview.html / docs/PRD.md 中的名称与示意
 *  5. 微信公众平台 → 设置 → 基本信息 → 小程序名称
 *     （真正对外显示的名称，代码改不了；平台规则 4~30 字符，1 个汉字算 2 字符，名称全平台唯一）
 *
 * 工程目录名 / 开发者工具项目名是 babycare，属于工程标识，不随品牌名改动。
 */

const NAME = '慢慢记'
const SLOGAN = '轻轻记一笔，慢慢长大'
// 历史字段 LINE 保留作兼容别名，取值与 NAME 一致；不再拼接 SAGE
const LINE = NAME

module.exports = { NAME, LINE, SLOGAN }
