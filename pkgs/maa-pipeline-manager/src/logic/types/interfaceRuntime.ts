export type ControllerRuntimeBase = {
  name: string

  display_short_side?: number
  display_long_side?: number
  display_expand?: [number, number]
  display_raw?: boolean
  permission_required?: boolean
  attach_resource_path?: string[]
  option?: string[]
}

export type ControllerRuntimeVariant =
  | {
      type: 'adb'
      args: [
        adb_path: string,
        address: string,
        screencap: maa.ScreencapOrInputMethods,
        input: maa.ScreencapOrInputMethods,
        config: string
      ]
    }
  | {
      type: 'win32'
      args: [
        hwnd: maa.DesktopHandle,
        screencap: maa.ScreencapOrInputMethods,
        mouse: maa.ScreencapOrInputMethods,
        keyboard: maa.ScreencapOrInputMethods
      ]
    }
  | {
      type: 'playcover'
      args: [address: string, uuid: string]
    }
  | {
      type: 'gamepad'
      args: [hwnd: maa.DesktopHandle, screencap: maa.ScreencapOrInputMethods, gamepad: maa.Uint64]
    }
  | {
      // args[0]: 客户端侧组装好的 Linux 控制器配置 JSON（含 pipewire_source/display_no 标记字段），
      // 由 maa-server 在连接时解析、发现 gamescope 实例并注入 pw_node_id / eis_socket_path
      type: 'linux'
      args: [config: string]
    }
  | {
      // 真机 iPhone/iPad（xdb Server）。udid 必填；connection 为 MaaIOSConnectionMethod 数值；
      // config 为传给控制器的 JSON 字符串（server_port / wifi_address / wifi_port / shared_control 等）
      type: 'ios'
      args: [
        udid: string,
        screencap: maa.ScreencapOrInputMethods,
        connection: number,
        config: string
      ]
    }
  | {
      // 原生 macOS 应用。window_id 为 MacOSController.find() 返回的窗口句柄数值
      type: 'macos'
      args: [
        window_id: number,
        screencap: maa.ScreencapOrInputMethods,
        input: maa.ScreencapOrInputMethods
      ]
    }
  | {
      type: 'vscFixed'
      args: [image: string]
    }

export type ControllerRuntime = ControllerRuntimeBase & ControllerRuntimeVariant

export type ResourceRuntime = {
  name: string

  paths: string[]
  option?: string[]
}

export type TaskRuntime = {
  tasks: {
    name: string
    entry: string
    pipeline_override: unknown[]
  }[]
}

export type AgentRuntime = {
  child_exec?: string
  child_args?: string[]
  identifier?: string
  debug_session?: string
}

export type InterfaceRuntime = {
  root: string
  controller: ControllerRuntime
  resource: ResourceRuntime
  task: TaskRuntime
  agent: AgentRuntime[]
}
