/** 应用业务错误码。 */
export enum HttpCode {
  /** 请求处理成功。 */
  SUCCESS = 0,

  /** 请求参数无效。 */
  BAD_REQUEST = 40001,

  /** 请求未通过身份认证。 */
  UNAUTHORIZED = 40100,

  /** 刷新令牌已失效，客户端应结束当前会话。 */
  REFRESH_TOKEN_INVALID = 40101,

  /** 当前身份无权执行请求。 */
  FORBIDDEN = 40300,

  /** 请求的资源不存在。 */
  NOT_FOUND = 40400,

  /** 请求与当前资源状态冲突。 */
  CONFLICT = 40900,

  /** 文章当前版本已变化，操作前需要重新确认。 */
  ARTICLE_VERSION_CONFLICT = 40901,

  /** 草稿已被其他编辑页面更新。 */
  ARTICLE_DRAFT_REVISION_CONFLICT = 40902,

  /** 文章已有待审核版本。 */
  ARTICLE_REVIEW_PENDING = 40903,

  /** 待审核版本已完成审核，不能再次处理。 */
  ARTICLE_REVIEW_STATE_CONFLICT = 40904,

  /** 请求参数无法通过业务校验。 */
  UNPROCESSABLE_ENTITY = 42200,

  /** 请求超过访问频率限制。 */
  TOO_MANY_REQUESTS = 42900,

  /** 服务端发生未预期错误。 */
  INTERNAL_SERVER_ERROR = 50000
}
