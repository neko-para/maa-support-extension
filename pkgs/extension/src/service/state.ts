import type { CropSettings, EvalTaskConfig } from '@nekosu/maa-types'

import { BaseService, context } from './context'

export type State = {
  admin?: boolean
  debugMode?: boolean
  saveDraw?: boolean
  saveOnError?: boolean

  activeWorkspace?: string
  activeInterface?: string

  uploadDir?: string
  cropSettings?: CropSettings

  breakTasks?: string[]

  evalTaskConfig?: EvalTaskConfig

  /** 每个 interface（interfaceRelative）当前激活的任务配置 id */
  activeTaskConfigByInterface?: Record<string, string>
}

const stateKey = 'stateService:state'

export class StateService extends BaseService {
  state: State = {}

  constructor() {
    super()
    console.log('construct StateService')

    this.state = (context.workspaceState.get(stateKey) as State | undefined) ?? {}
  }

  async init() {
    console.log('init StateService')
  }

  reduce(change: Partial<State>) {
    this.state = {
      ...this.state,
      ...change
    }
    context.workspaceState.update(stateKey, this.state)
  }
}
