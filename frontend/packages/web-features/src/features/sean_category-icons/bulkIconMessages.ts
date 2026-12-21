import { useLocale } from '@beecount/ui'

const zh = {
  selectionHint: '勾选按钮作用于当前搜索结果；已选择数量包含其他页及搜索外的项目。',
  previous: '上一页', next: '下一页', page: '页',
  allMatched: '勾选已匹配（含自定义图片）', manual: '手动选择', operationError: '操作未完成，请重新读取分类并检查逐项结果。',
  title: '批量更新图标', hint: '更新的是你的跨账本分类图标。只替换图片，保留分类名称、收支类型、层级和交易数据。',
  defaults: '默认勾选明确匹配且未使用自定义图片的分类。自定义图片默认不勾选；选择后将替换为右侧预览。',
  openError: '读取分类失败，请重试。', empty: '没有可更新的分类。', limit: '已读取 5,000 个分类，可能还有未展示的分类；本次仅处理当前预览。',
  loading: '正在读取分类…', search: '搜索分类名称', safe: '勾选明确匹配项', clear: '清空勾选', custom: '自定义图片，默认保留',
  name: '名称匹配', keyword: '别名匹配', ambiguous: '多个候选，请选择', none: '未匹配，请选择', choose: '跳过 / 选择图标',
  current: '当前', proposed: '替换为', selected: '已选择', confirm: '确认替换所选图标', cancel: '关闭', stop: '停止后续更新',
  running: '正在逐项保存，请保持页面打开。停止后，已提交的更新会保留。', done: '处理完成', reload: '重新读取并匹配',
  updated: '已更新', unchanged: '已是相同图片', changed: '分类已变化，已跳过', failed: '更新失败，可重新匹配后重试', stopped: '未提交',
  noLedger: '请先选择一个你拥有的账本。', disabled: '请选择你拥有的账本后使用批量更新。', presetFor: '选择图标：', selectFor: '替换分类图标：',
  results: '逐项结果', summary: '逐项保存，成功项目会正常同步到手机；失败项目不会撤回已成功的更新。',
}
type Messages = typeof zh
const en: Messages = {
  selectionHint: 'Selection buttons apply to search results. The selected count includes other pages and hidden search results.',
  previous: 'Previous', next: 'Next', page: 'Page',
  allMatched: 'Select matched (including custom images)', manual: 'Manual selection', operationError: 'Operation incomplete. Reload categories and check individual results.',
  title: 'Update icons in bulk', hint: 'Updates your categories across ledgers. Only images change; names, types, hierarchy and transactions stay intact.',
  defaults: 'Clear matches without custom images are selected by default. Custom images stay unchecked; selecting one replaces it with the preview.',
  openError: 'Could not load categories. Please retry.', empty: 'No categories to update.', limit: 'Loaded 5,000 categories; more may exist. Only this preview is processed.',
  loading: 'Loading categories…', search: 'Search category names', safe: 'Select clear matches', clear: 'Clear selection', custom: 'Custom image, kept by default',
  name: 'Name match', keyword: 'Alias match', ambiguous: 'Multiple matches; choose an icon', none: 'No match; choose an icon', choose: 'Skip / choose icon',
  current: 'Current', proposed: 'Replace with', selected: 'Selected', confirm: 'Confirm selected replacements', cancel: 'Close', stop: 'Stop remaining updates',
  running: 'Saving one at a time. Keep this page open. Stopping keeps submitted updates.', done: 'Finished', reload: 'Reload and match again',
  updated: 'Updated', unchanged: 'Already the same image', changed: 'Category changed; skipped', failed: 'Failed; reload and retry', stopped: 'Not submitted',
  noLedger: 'Select a ledger you own first.', disabled: 'Choose a ledger you own to update icons in bulk.', presetFor: 'Choose icon: ', selectFor: 'Replace category icon: ',
  results: 'Results', summary: 'Each update is saved separately and syncs normally to mobile. Failures do not undo successful updates.',
}
const tw: Messages = {
  selectionHint: '勾選按鈕作用於目前搜尋結果；已選擇數量包含其他頁及搜尋外的項目。',
  previous: '上一頁', next: '下一頁', page: '頁',
  allMatched: '勾選已符合項目（含自訂圖片）', manual: '手動選擇', operationError: '操作未完成，請重新讀取分類並檢查逐項結果。',
  title: '批次更新圖示', hint: '更新你的跨帳本分類圖示。只替換圖片，保留分類名稱、收支類型、層級及交易資料。',
  defaults: '預設勾選明確符合且未使用自訂圖片的分類。自訂圖片預設不勾選；勾選後將替換為右側預覽。',
  openError: '讀取分類失敗，請重試。', empty: '沒有可更新的分類。', limit: '已讀取 5,000 個分類，可能還有未顯示的分類；本次僅處理目前預覽。',
  loading: '正在讀取分類…', search: '搜尋分類名稱', safe: '勾選明確符合項目', clear: '清空勾選', custom: '自訂圖片，預設保留',
  name: '名稱符合', keyword: '別名符合', ambiguous: '多個候選，請選擇', none: '未符合，請選擇', choose: '略過 / 選擇圖示',
  current: '目前', proposed: '替換為', selected: '已選擇', confirm: '確認替換所選圖示', cancel: '關閉', stop: '停止後續更新',
  running: '正在逐項儲存，請保持頁面開啟。停止後，已提交的更新會保留。', done: '處理完成', reload: '重新讀取並比對',
  updated: '已更新', unchanged: '已是相同圖片', changed: '分類已變更，已略過', failed: '更新失敗，可重新比對後重試', stopped: '未提交',
  noLedger: '請先選擇你擁有的帳本。', disabled: '請選擇你擁有的帳本後使用批次更新。', presetFor: '選擇圖示：', selectFor: '替換分類圖示：',
  results: '逐項結果', summary: '逐項儲存，成功項目會正常同步至手機；失敗項目不會撤回已成功的更新。',
}
export function useBulkIconMessages(): Messages {
  const { locale } = useLocale()
  return locale === 'en' ? en : locale === 'zh-TW' ? tw : zh
}
