import type { DeliveryChannel } from "./application.js";

export type CatalogSort = "recommended" | "latest" | "popular" | "rating";
export type TrustLabel =
  | "experimental"
  | "verified"
  | "recommended"
  | "deprecated";
export type CatalogHealthStatus = "unknown" | "healthy" | "degraded" | "failed";

export interface CatalogQuery {
  query?: string;
  categoryId?: string;
  tagIds?: readonly string[];
  applicationType?: string;
  sort: CatalogSort;
  page: number;
  pageSize: number;
}

export interface CatalogEntry {
  applicationId: string;
  name: string;
  summary: string;
  departmentId: string;
  categoryId: string;
  /** 分类名称（自定义分类审核通过后为新增分类名）。 */
  categoryName: string | null;
  tagIds: readonly string[];
  /** 标签名称（与 tagIds 同序）。 */
  tagNames?: readonly string[];
  /** 已通过扫描的截图资产 ID（用于市场详情截图预览）。 */
  screenshotAssetIds?: readonly string[];
  trustLabels: readonly TrustLabel[];
  currentVersionId: string;
  publishedAt: string;
  deliveryChannels: readonly DeliveryChannel[];
  likeCount: number;
  ratingAverage: number | null;
  ratingCount?: number;
  /** 当前用户（actor）的评分（1-5）；未评分时为 null。 */
  myRating: number | null;
  /** 当前用户（actor）是否已点赞。 */
  likedByMe: boolean;
  maintainers?: readonly string[];
  attachments?: readonly {
    assetId: string;
    name: string;
    type: "pdf" | "docx" | "doc" | "other";
    size: string;
  }[];
  capabilities?: {
    canResolveDelivery: boolean;
    canLike: boolean;
    canRate: boolean;
    canComment: boolean;
    canSubmitFeedback: boolean;
    canModerateComments: boolean;
    canEditRisk: boolean;
    canReplyOfficial?: boolean;
    /** 当前用户可否回复评论（所有有互动权限的员工）。 */
    canReply?: boolean;
  };
  healthStatus: CatalogHealthStatus;
  deprecatedReason: string | null;
  replacementApplicationId: string | null;
}

export interface RiskDescription {
  riskDescription: string;
}

export interface SaveRiskDescriptionInput {
  riskDescription: string;
}

/** 目录分类摘要条目（投影自 `catalog_categories`，仅暴露公开只读字段）。 */
export interface CategorySummary {
  categoryId: string;
  name: string;
  isHot: boolean;
}

/**
 * Portal 分类目录只读响应信封。
 * `count` 恒等于 `items.length`；空目录响应为 `{ count: 0, items: [] }`。
 */
export interface PortalCategoryListResponse {
  count: number;
  items: readonly CategorySummary[];
}
