import type { TaskHostToWeb, TaskWebToHost } from '@nekosu/maa-types'

import { useIpc } from '../utils/ipc'

export const ipc = useIpc<TaskHostToWeb, TaskWebToHost>()
