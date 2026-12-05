import type {
  ControllerRuntimeConstants,
  Interface,
  InterfaceConfig
} from '@nekosu/maa-pipeline-manager/logic'

// The panel only checks whether a runtime can be built. The extension host rebuilds it
// with native constants before launch, so these values must be complete but need not be native.
const validationPlaceholder = '0' as maa.Uint64

export const controllerRuntimeConstants = {
  Win32ScreencapMethod: {
    GDI: validationPlaceholder,
    FramePool: validationPlaceholder,
    DXGI_DesktopDup: validationPlaceholder,
    DXGI_DesktopDup_Window: validationPlaceholder,
    PrintWindow: validationPlaceholder,
    ScreenDC: validationPlaceholder,
    All: validationPlaceholder,
    Foreground: validationPlaceholder,
    Background: validationPlaceholder
  },
  Win32InputMethod: {
    Seize: validationPlaceholder,
    SendMessage: validationPlaceholder,
    PostMessage: validationPlaceholder,
    LegacyEvent: validationPlaceholder,
    PostThreadMessage: validationPlaceholder,
    SendMessageWithCursorPos: validationPlaceholder,
    PostMessageWithCursorPos: validationPlaceholder,
    SendMessageWithWindowPos: validationPlaceholder,
    PostMessageWithWindowPos: validationPlaceholder,
    Interception: validationPlaceholder,
    AnchoredTouch: validationPlaceholder
  },
  GamepadType: {
    Xbox360: validationPlaceholder,
    DualShock4: validationPlaceholder
  },
  LinuxScreencapMethod: {
    Wlr: validationPlaceholder,
    ExtImage: validationPlaceholder,
    PipeWire: validationPlaceholder
  },
  LinuxInputMethod: {
    Wlr: validationPlaceholder,
    UInput: validationPlaceholder,
    Libei: validationPlaceholder
  },
  IOSScreencapMethod: {
    Stream: validationPlaceholder,
    ScreenshotService: validationPlaceholder,
    All: validationPlaceholder,
    Default: validationPlaceholder
  },
  IOSConnectionMethod: {
    Auto: 0,
    USB: 1,
    WiFi: 2
  },
  MacOSScreencapMethod: {
    ScreenCaptureKit: validationPlaceholder
  },
  MacOSInputMethod: {
    GlobalEvent: validationPlaceholder,
    PostToPid: validationPlaceholder
  }
} satisfies ControllerRuntimeConstants

export function buildControllerRuntimeBase(
  interfaceJson: Interface | undefined,
  config: InterfaceConfig | undefined
) {
  if (!interfaceJson || !config) {
    return null
  }
  if (config.controller === '$fixed') {
    return {
      name: '$fixed'
    }
  }
  return interfaceJson.controller?.find(ctrl => ctrl.name === config.controller) ?? null
}
