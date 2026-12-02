import { Controller, Get, Header, Inject } from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from "@nestjs/swagger";
import { PERMISSIONS } from "@ai-hub/contracts";

import { ObservabilityMetrics } from "./metrics.js";
import { OBSERVABILITY_METRICS } from "./tokens.js";
import { RequiresPermissions } from "../../authorization/authorization.decorator.js";

@ApiTags("指标")
@Controller("internal/metrics")
// 安全：/internal/metrics 暴露内部运行时指标（缓存命中率、队列深度、
// LLM 网关配额等），曾以 @Public() 放行任何能访问到端口的请求。
// 现要求 security.read 权限；生产环境由 nginx 限制仅 Prometheus 抓取，
// Prometheus 本身不携带业务 Cookie——此处权限仅作为应用层兜底，
// 真实访问控制依赖网络隔离（internal 网络 + nginx 白名单）。
@RequiresPermissions(PERMISSIONS.SECURITY_READ)
export class MetricsController {
  public constructor(
    @Inject(OBSERVABILITY_METRICS)
    private readonly metrics: ObservabilityMetrics,
  ) {}

  @Get()
  @Header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
  @ApiOperation({
    summary: "Prometheus 指标",
    description: "返回 Prometheus 文本格式指标。",
  })
  @ApiProduces("text/plain")
  @ApiOkResponse({
    description: "Prometheus 文本格式指标",
    schema: { type: "string" },
  })
  public getMetrics(): Promise<string> {
    return this.metrics.metricsText();
  }
}
