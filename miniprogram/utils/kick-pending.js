// 胎动计数结果页的临时数据中转。
// 独立模块保存 pending 记录，避免 result 页通过 require(Page 模块) 读取 session 的模块级变量
// （小程序下 Page 模块不可靠，二次进入会拿到 null）。take() 取出后自动清空，防止重复保存。
let pending = null

function set(record) {
  pending = record
}

function take() {
  const record = pending
  pending = null
  return record
}

function peek() {
  return pending
}

module.exports = { set, take, peek }
