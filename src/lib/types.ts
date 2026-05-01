export interface Project {
  id: string
  name: string
  description: string
  status: 'active' | 'archived' | 'draft'
  color: string
  agents: string[]
  skills: string[]
  hooks: string[]
  tasks: string[]
  createdAt: string
  updatedAt: string
}

export interface Agent {
  id: string
  name: string
  description: string
  model: string
  provider: 'anthropic' | 'openai' | 'google' | 'local' | 'custom'
  status: 'active' | 'inactive' | 'error'
  skills: string[]
  projectId: string | null
  config: Record<string, string>
  createdAt: string
  updatedAt: string
}

export interface Skill {
  id: string
  name: string
  description: string
  author: string
  category: 'development' | 'testing' | 'security' | 'productivity' | 'context' | 'automation' | 'data' | 'custom'
  platform: string[]
  installCmd: string
  installed: boolean
  version: string
  url: string
  createdAt: string
}

export interface Hook {
  id: string
  name: string
  description: string
  type: 'pre-tool' | 'post-tool' | 'pre-commit' | 'post-commit' | 'on-save' | 'on-error' | 'scheduled' | 'webhook' | 'custom'
  trigger: string
  action: string
  enabled: boolean
  projectId: string | null
  agentId: string | null
  createdAt: string
  updatedAt: string
}

export interface KnowledgeEntry {
  id: string
  title: string
  content: string
  category: 'entity' | 'concept' | 'source' | 'synthesis' | 'log'
  tags: string[]
  links: string[]
  projectId: string | null
  createdAt: string
  updatedAt: string
}

export interface Task {
  id: string
  title: string
  description: string
  status: 'backlog' | 'todo' | 'in-progress' | 'done' | 'blocked'
  priority: 'low' | 'medium' | 'high' | 'critical'
  projectId: string | null
  agentId: string | null
  dueDate: string | null
  tags: string[]
  // Execution
  runMode: 'manual' | 'immediate' | 'scheduled'
  cronExpression: string | null   // e.g. "0 */6 * * *"
  lastRunAt: string | null
  nextRunAt: string | null
  runLog: string[]               // last N execution log lines
  createdAt: string
  updatedAt: string
}

export interface ActivityItem {
  id: string
  type: 'project' | 'agent' | 'skill' | 'hook' | 'knowledge' | 'task'
  action: string
  target: string
  timestamp: string
}

export type NavItem = {
  name: string
  href: string
  icon: string
  badge?: number
}

// ── Orchestration ──────────────────────────────────────────────────────────────
// Inspired by:
//  - Multi-agent "blackboard" pattern (shared scratchpad written by every agent)
//  - Karpathy's LLM Wiki (compile knowledge once, re-use as context)
//  - Human-in-the-loop checkpoints (CrewAI / AutoGen style approval gates)

export type AgentRole =
  | 'planner'    // breaks the task into steps
  | 'researcher' // gathers context from KB / sources
  | 'executor'   // does the actual work / produces artefacts
  | 'reviewer'   // validates the executor's output
  | 'critic'     // adversarial — finds problems
  | 'summarizer' // distils run into knowledge entries

export interface TeamMember {
  agentId: string
  role: AgentRole
  order: number              // step order in the workflow
  requiresApproval: boolean  // pause for human gate after this step
}

export interface Team {
  id: string
  name: string
  description: string
  projectId: string | null
  members: TeamMember[]
  // Loop config
  maxIterations: number      // how many propose→review cycles before forced stop
  autoCompileKnowledge: boolean  // distil run into KB entries on completion
  createdAt: string
  updatedAt: string
}

export type MessageRole = 'system' | 'user' | 'agent' | 'tool'

export interface Message {
  id: number
  workflowRunId: number
  role: MessageRole
  agentId: string | null     // null for user / system messages
  agentRole: AgentRole | null
  content: string
  createdAt: number          // unix seconds
}

export type SuggestionStatus = 'pending' | 'approved' | 'rejected' | 'revised'

export interface Suggestion {
  id: number
  workflowRunId: number
  stepIndex: number
  agentId: string
  agentRole: AgentRole
  title: string
  content: string            // proposed action / output
  status: SuggestionStatus
  feedback: string | null    // user's revision notes
  createdAt: number
  resolvedAt: number | null
}

export type WorkflowStatus =
  | 'running'
  | 'awaiting_approval'
  | 'done'
  | 'rejected'
  | 'error'

export interface WorkflowRun {
  id: number
  taskId: string
  teamId: string | null
  projectId: string | null
  status: WorkflowStatus
  currentStep: number        // index into team.members
  iteration: number
  startedAt: number
  finishedAt: number | null
  // Shared scratchpad — every agent reads & appends to it (blackboard pattern)
  scratchpad: string
  // Compiled context bundle assembled before the run started
  contextBundle: string
}

