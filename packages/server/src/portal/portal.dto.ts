import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import type { ApplicationDraft } from "@ai-hub/contracts";
import type { PortalResourceStatus } from "@ai-hub/database";
import type {
  DashboardCommentQuery,
  PortalListInput,
  PortalListSortBy,
  PortalNativeResourceType,
  PortalResourceType,
  PortalSkillPackageInput,
  PortalSkillPackageSortBy,
} from "./portal.types.js";

export class PortalApplicationDraftDetailDto {
  @ApiProperty({ type: Object })
  resource!: unknown;
  @ApiProperty({ type: Object })
  applicationDraft!: ApplicationDraft;
  @ApiProperty({ type: String, format: "date-time" })
  draftUpdatedAt!: string;
}

export class PortalListQueryDto {
  /** 关键词搜索（目标参数 `q`）。 */
  @IsOptional()
  @IsString()
  q?: string;

  /** 旧调用方别名：等价于 `q`，`q` 优先。 */
  @IsOptional()
  @IsString()
  query?: string;

  @IsOptional()
  @IsString()
  ownerEmployeeId?: string;

  @IsOptional()
  @IsIn([
    "draft",
    "in_review",
    "approved",
    "published",
    "withdrawn",
    "archived",
  ])
  status?: PortalResourceStatus;

  @IsOptional()
  @IsIn([
    "score",
    "updated_at",
    "stars",
    "downloads",
    "installs",
    "latest",
    "name",
  ])
  sortBy?: PortalListSortBy;

  /** 分类目录 categoryId；仅 app 有目录元数据列证据。 */
  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  page?: string;

  @IsOptional()
  @IsString()
  pageSize?: string;
}

export class CreatePortalDraftDto {
  @IsIn(["app", "skill", "plugin", "mcp"])
  resourceType!: PortalResourceType;

  @IsString()
  @Length(1, 120)
  slug!: string;

  @IsString()
  @Length(2, 160)
  name!: string;

  @IsString()
  @Length(2, 2000)
  summary!: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  /** 标准 ApplicationDraft；metadata 中的完整旧草稿也继续兼容。 */
  @IsOptional()
  @IsObject()
  applicationDraft?: ApplicationDraft;
}

export class UpdatePortalDraftDto {
  @IsString()
  @Length(1, 120)
  slug!: string;

  @IsString()
  @Length(2, 160)
  name!: string;

  @IsString()
  @Length(2, 2000)
  summary!: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  /** 标准 ApplicationDraft；app 更新时必须提供完整草稿。 */
  @IsOptional()
  @IsObject()
  applicationDraft?: ApplicationDraft;
}

export class CreatePortalVersionDto {
  @IsString()
  @Length(1, 64)
  version!: string;

  @IsString()
  @MaxLength(8000)
  changelog!: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class PortalReviewRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  comment?: string;
}

export class PortalWithdrawRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  reason?: string;
}

export class FavoriteRequestDto {
  @IsBoolean()
  active!: boolean;
}

export class CommentRequestDto {
  @IsString()
  @Length(1, 4000)
  body!: string;

  @IsOptional()
  @IsString()
  parentCommentId?: string | null;
}

export class HuntVoteRequestDto {
  @IsString()
  periodId!: string;

  @IsString()
  entryId!: string;
}

/** 门户分类目录条目（Swagger 投影）。 */
export class PortalCategorySummaryDto {
  @ApiProperty({
    type: String,
    description: "分类 ID",
    example: "document_office",
  })
  categoryId!: string;

  @ApiProperty({ type: String, description: "分类名称", example: "效率工具" })
  name!: string;

  @ApiProperty({ type: Boolean, description: "是否热门", example: true })
  isHot!: boolean;
}

/** 门户分类目录只读响应信封；count 恒等于 items.length。 */
export class PortalCategoryListResponseDto {
  @ApiProperty({
    type: Number,
    description: "条目数（恒等于 items.length）",
    example: 3,
  })
  count!: number;

  @ApiProperty({
    type: () => PortalCategorySummaryDto,
    isArray: true,
    description: "分类条目",
  })
  items!: PortalCategorySummaryDto[];
}

export class PortalHuntEntryDto {
  @ApiProperty({ type: String })
  periodId!: string;
  @ApiProperty({ type: String })
  periodName!: string;
  @ApiProperty({ type: String })
  periodStatus!: string;
  @ApiProperty({ type: String })
  entryId!: string;
  @ApiProperty({ type: String })
  applicationId!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: String })
  summary!: string;
  @ApiProperty({ type: Number })
  voteCount!: number;
  @ApiProperty({ type: Boolean })
  hasVoted!: boolean;
}

export class DashboardCommentsQueryDto {
  @IsOptional()
  @IsIn(["replies", "mine"])
  view?: "replies" | "mine";

  @IsOptional()
  @IsIn(["app", "skill", "plugin", "mcp"])
  resourceType?: PortalResourceType;

  @IsOptional()
  @IsIn(["latest", "oldest"])
  sort?: "latest" | "oldest";

  @IsOptional()
  @IsString()
  page?: string;

  @IsOptional()
  @IsString()
  pageSize?: string;
}

/** 技能文件树清单查询；`version` 缺省取当前版本，无 namespace 列证据。 */
export class PortalSkillFilesQueryDto {
  @IsOptional()
  @IsString()
  version?: string;
}

/** 技能单文件预览查询；`path` 为表内 `name`，不含目录层级。 */
export class PortalSkillFileQueryDto {
  @IsOptional()
  @IsString()
  version?: string;

  @IsOptional()
  @IsString()
  path?: string;
}

/** 公开评论列表排序；仅 `new`（最新）有 created_at 列证据，hot 无评分/点赞列。 */
export class PortalCommentsQueryDto {
  @IsOptional()
  @IsIn(["new"])
  sort?: string;
}

/** 专家包列表查询；包表只有 name/summary/owner/status/时间列，无收藏/下载/评分/分类列。 */
export class PortalSkillPackageQueryDto {
  /** 关键词搜索，匹配名称/摘要。 */
  @IsOptional()
  @IsString()
  q?: string;

  /** 旧调用方别名：等价于 `q`，`q` 优先。 */
  @IsOptional()
  @IsString()
  query?: string;

  @IsOptional()
  @IsIn(["latest", "updated_at", "name"])
  sortBy?: PortalSkillPackageSortBy;

  @IsOptional()
  @IsString()
  page?: string;

  @IsOptional()
  @IsString()
  pageSize?: string;
}

/**
 * 公开批量只读请求草案：按技能 resourceId 批量读取；不落请求体、不写库。
 * 目标站请求键未在证据中留存，`ids` 为本机只读草案，待契约复核。
 */
export class PortalSkillBatchRequestDto {
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(100)
  ids!: string[];
}

export type PortalCommentSort = "new" | null;

export function toPortalCommentSort(
  query: PortalCommentsQueryDto,
): PortalCommentSort {
  return query.sort === "new" ? "new" : null;
}

export function toPortalVersionLabel(
  query: PortalSkillFilesQueryDto | PortalSkillFileQueryDto,
): string | null {
  const version = query.version?.trim();
  return version === undefined || version === "" ? null : version;
}

export function toPortalListInput(query: PortalListQueryDto): PortalListInput {
  const keyword = query.q ?? query.query;
  const category = query.category?.trim();
  return {
    ...(keyword === undefined ? {} : { query: keyword }),
    ...(query.ownerEmployeeId === undefined
      ? {}
      : { ownerEmployeeId: query.ownerEmployeeId }),
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(category === undefined || category === "" ? {} : { category }),
    sortBy: query.sortBy ?? "score",
    page: positiveInteger(query.page, 1),
    pageSize: Math.min(positiveInteger(query.pageSize, 20), 100),
  };
}

export function toPortalSkillPackageInput(
  query: PortalSkillPackageQueryDto,
): PortalSkillPackageInput {
  const keyword = query.q ?? query.query;
  return {
    ...(keyword === undefined ? {} : { query: keyword }),
    sortBy: query.sortBy ?? "latest",
    page: positiveInteger(query.page, 1),
    pageSize: Math.min(positiveInteger(query.pageSize, 20), 100),
  };
}

export function toDashboardCommentQuery(
  query: DashboardCommentsQueryDto,
): DashboardCommentQuery {
  return {
    view: query.view ?? "replies",
    ...(query.resourceType === undefined
      ? {}
      : { resourceType: query.resourceType }),
    sort: query.sort ?? "latest",
    page: positiveInteger(query.page, 1),
    pageSize: Math.min(positiveInteger(query.pageSize, 20), 100),
  };
}

export function parseResourceType(value: string): PortalResourceType {
  if (
    value === "app" ||
    value === "skill" ||
    value === "plugin" ||
    value === "mcp"
  )
    return value;
  throw new Error("PORTAL_RESOURCE_TYPE_INVALID");
}

export function parseNativeResourceType(
  value: string,
): PortalNativeResourceType {
  const type = parseResourceType(value);
  if (type === "app") throw new Error("PORTAL_NATIVE_RESOURCE_TYPE_REQUIRED");
  return type;
}

function positiveInteger(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}
