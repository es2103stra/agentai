/**
 * MAX Core 0.1 — минимальное независимое ядро управления инструментами.
 * Без доступа к Node.js или системным API: платформенные адаптеры подключаются отдельно.
 */

export type Capability =
  | "browser.navigate"
  | "browser.read"
  | "system.files.read"
  | "system.process.launch";

export interface AgentContext {
  readonly agentId: string;
  readonly capabilities: ReadonlySet<Capability>;
}

export interface Tool<I = unknown, O = unknown> {
  readonly name: string;
  readonly capability: Capability;
  execute(input: I, context: AgentContext): O | Promise<O>;
}

export class MaxKernelError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "TOOL_NOT_FOUND"
      | "TOOL_ALREADY_REGISTERED"
      | "PERMISSION_DENIED",
  ) {
    super(message);
    this.name = "MaxKernelError";
  }
}

/**
 * Ядро не исполняет произвольный код от агента.
 * Агент может вызвать только явно зарегистрированный инструмент
 * и только при наличии соответствующего разрешения.
 */
export class MaxKernel {
  private readonly tools = new Map<string, Tool<unknown, unknown>>();
  private readonly grants = new Map<string, Set<Capability>>();

  registerTool<I, O>(tool: Tool<I, O>): void {
    if (this.tools.has(tool.name)) {
      throw new MaxKernelError(
        `Tool "${tool.name}" is already registered`,
        "TOOL_ALREADY_REGISTERED",
      );
    }

    this.tools.set(tool.name, tool as Tool<unknown, unknown>);
  }

  grant(agentId: string, capability: Capability): void {
    const permissions = this.grants.get(agentId) ?? new Set<Capability>();
    permissions.add(capability);
    this.grants.set(agentId, permissions);
  }

  revoke(agentId: string, capability: Capability): void {
    this.grants.get(agentId)?.delete(capability);
  }

  getCapabilities(agentId: string): ReadonlySet<Capability> {
    return new Set(this.grants.get(agentId) ?? []);
  }

  async execute<I, O>(
    agentId: string,
    toolName: string,
    input: I,
  ): Promise<O> {
    const tool = this.tools.get(toolName);

    if (!tool) {
      throw new MaxKernelError(
        `Tool "${toolName}" is not registered`,
        "TOOL_NOT_FOUND",
      );
    }

    const capabilities = this.grants.get(agentId);
    if (!capabilities?.has(tool.capability)) {
      throw new MaxKernelError(
        `Agent "${agentId}" lacks "${tool.capability}" permission`,
        "PERMISSION_DENIED",
      );
    }

    const context: AgentContext = {
      agentId,
      capabilities: new Set(capabilities),
    };

    return (await tool.execute(input, context)) as O;
  }
}
