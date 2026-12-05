<script setup lang="ts">
import {
  NButton,
  NCard,
  NDropdown,
  NFlex,
  NInput,
  NInputNumber,
  NPopselect,
  NSelect,
  NText
} from 'naive-ui'
import type { DropdownMixedOption } from 'naive-ui/es/dropdown/src/interface'
import type { SelectMixedOption } from 'naive-ui/es/select/src/interface'
import { computed, ref } from 'vue'

import Tooltip from '../../components/AppTooltip.vue'
import JsonCode from '../../components/JsonCode.vue'
import { useLabelMap } from '../../components/task/useCaseLabels'
import { t } from '../../utils/locale'
import { ipc } from '../ipc'
import { hostState, interfaceJson } from '../state'
import { makeBrief } from '../utils'

const showAdbConfig = ref(false)

const controllerLabels = useLabelMap(() =>
  (interfaceJson.value?.controller ?? []).map(info => ({ id: info.name, label: info.label }))
)

const controllerOptions = computed(() => {
  return (interfaceJson.value?.controller ?? [])
    .map((info, index) => {
      return {
        value: index,
        label: controllerLabels.value[info.name] || info.name
      } satisfies SelectMixedOption
    })
    .concat({
      value: -1,
      label: 'Fixed Image'
    })
})

const currentController = computed(() => {
  const curr = hostState.value.interfaceConfigJson?.controller
  if (curr === '$fixed') {
    return -1
  }
  const index = interfaceJson.value?.controller?.findIndex(info => info.name === curr) ?? -1
  return index === -1 ? null : index
})

const currentControllerMeta = computed(() => {
  if (currentController.value === null) {
    return null
  }
  if (currentController.value === -1) {
    return {
      type: 'Fixed'
    } as {
      type: 'Fixed'
      adb?: never
      win32?: never
    }
  }
  return interfaceJson.value?.controller?.[currentController.value] ?? null
})

const currentType = computed(() => {
  return currentControllerMeta.value?.type
})

function switchController(index: number) {
  ipc.send({
    command: 'selectController',
    index
  })
}

const adbDevices = ref<maa.AdbDevice[]>([])

const refreshingAdb = ref(false)
const selectingAdb = ref(false)

const adbOptions = computed(() => {
  return adbDevices.value.map((info, index) => {
    return {
      key: index,
      label: info[0]
    } satisfies DropdownMixedOption
  })
})

async function refreshAdb() {
  refreshingAdb.value = true
  adbDevices.value =
    ((await ipc.call({
      command: 'refreshAdb'
    })) as maa.AdbDevice[] | null) ?? []
  refreshingAdb.value = false
}

function configAdb(index: number) {
  const opt = adbDevices.value[index]!
  ipc.send({
    command: 'configAdb',
    adb: opt[1],
    address: opt[2],
    screencap: opt[3],
    input: opt[4],
    config: JSON.parse(opt[5])
  })
}

async function nativeSelectAdb() {
  selectingAdb.value = true
  const choice = (await ipc.call({
    command: 'showSelect',
    options: adbDevices.value.map((info, index) => {
      return {
        value: index,
        title: info[0],
        subtitle: `${info[1]} ${info[2]}`
      }
    })
  })) as number | null
  if (typeof choice === 'number') {
    configAdb(choice)
  }
  selectingAdb.value = false
}

const desktopDevices = ref<maa.DesktopDevice[]>([])
const currDeviceWin32 = computed(() => {
  return desktopDevices.value.find(
    info => info[0] === hostState.value.interfaceConfigJson?.win32?.hwnd
  )
})
const currDeviceGamepad = computed(() => {
  return desktopDevices.value.find(
    info => info[0] === hostState.value.interfaceConfigJson?.gamepad?.hwnd
  )
})

const refreshingDesktop = ref(false)
const selectingDesktop = ref(false)

const makeBriefDev = (dev: maa.DesktopDevice) => {
  return [dev[0], makeBrief(dev[1]), makeBrief(dev[2])].join('-')
}

const desktopOptions = computed(() => {
  return desktopDevices.value.map((info, index) => {
    return {
      value: index,
      label: makeBriefDev(info)
    } satisfies SelectMixedOption
  })
})

async function refreshDesktop() {
  const filters: ((info: maa.DesktopDevice) => boolean)[] = []
  if (currentControllerMeta.value?.win32?.class_regex) {
    const reg = new RegExp(currentControllerMeta.value?.win32?.class_regex)
    filters.push(info => {
      return reg.test(info[1])
    })
  }
  if (currentControllerMeta.value?.win32?.window_regex) {
    const reg = new RegExp(currentControllerMeta.value?.win32?.window_regex)
    filters.push(info => {
      return reg.test(info[2])
    })
  }
  refreshingDesktop.value = true
  desktopDevices.value = (
    ((await ipc.call({
      command: 'refreshDesktop'
    })) as maa.DesktopDevice[] | null) ?? []
  ).filter(info => {
    return filters.map(f => f(info)).reduce((a, b) => a && b, true)
  })
  refreshingDesktop.value = false
}

function configDesktop(type: 'win32' | 'gamepad', index: number) {
  const opt = desktopDevices.value[index]!
  ipc.send({
    command: 'configDesktop',
    type,
    handle: opt[0]
  })
}

async function nativeSelectDesktop(type: 'win32' | 'gamepad') {
  selectingDesktop.value = true
  const choice = (await ipc.call({
    command: 'showSelect',
    options: desktopDevices.value.map((dev, index) => {
      return {
        value: index,
        title: `${dev[0]} ${dev[2]}`,
        subtitle: dev[1]
      }
    })
  })) as number | null
  if (typeof choice === 'number') {
    configDesktop(type, choice)
  }
  selectingDesktop.value = false
}

function configPlayCover(address: string) {
  ipc.send({
    command: 'configPlayCover',
    address
  })
}

// ============ iOS ============

const iosDevices = ref<maa.IOSDevice[]>([])
const refreshingIos = ref(false)
const selectingIos = ref(false)

const iosMeta = computed(() => {
  return (
    (
      currentControllerMeta.value as {
        ios?: { udid?: string; connection?: string; screencap?: string }
      } | null
    )?.ios ?? {}
  )
})

const iosUdid = computed(() => {
  return hostState.value.interfaceConfigJson?.ios?.udid ?? iosMeta.value.udid
})

const iosOptions = computed(() => {
  return iosDevices.value.map((info, index) => {
    return {
      value: index,
      label: `${info[0]} (${info[4]})`
    } satisfies SelectMixedOption
  })
})

const currIosDevice = computed(() => {
  return iosDevices.value.find(info => info[1] === iosUdid.value)
})

async function refreshIos() {
  refreshingIos.value = true
  try {
    iosDevices.value =
      ((await ipc.call({
        command: 'refreshIos'
      })) as maa.IOSDevice[] | null) ?? []
  } finally {
    refreshingIos.value = false
  }
}

function configIos(udid: string) {
  ipc.send({
    command: 'configIos',
    udid
  })
}

async function nativeSelectIos() {
  selectingIos.value = true
  try {
    const choice = (await ipc.call({
      command: 'showSelect',
      options: iosDevices.value.map((info, index) => {
        return {
          value: index,
          title: info[0],
          subtitle: `${info[1]} ${info[4]}`
        }
      })
    })) as number | null
    if (typeof choice === 'number') {
      configIos(iosDevices.value[choice]![1])
    }
  } finally {
    selectingIos.value = false
  }
}

// ============ MacOS ============

const macosWindows = ref<maa.DesktopDevice[]>([])
const refreshingMacos = ref(false)
const selectingMacos = ref(false)

const macosMeta = computed(() => {
  return (
    (
      currentControllerMeta.value as {
        macos?: { title_regex?: string; screencap?: string; input?: string }
      } | null
    )?.macos ?? {}
  )
})

const macosOptions = computed(() => {
  return macosWindows.value.map((info, index) => {
    return {
      value: index,
      label: `${info[0]} ${makeBrief(info[2])}`
    } satisfies SelectMixedOption
  })
})

const currMacosWindow = computed(() => {
  return macosWindows.value.find(
    info => Number(info[0]) === hostState.value.interfaceConfigJson?.macos?.window_id
  )
})

async function refreshMacos() {
  const titleRegex = macosMeta.value.title_regex
  let regex: RegExp | undefined
  if (titleRegex) {
    try {
      regex = new RegExp(titleRegex)
    } catch {
      macosWindows.value = []
      return
    }
  }

  refreshingMacos.value = true
  try {
    const windows =
      ((await ipc.call({
        command: 'refreshMacos'
      })) as maa.DesktopDevice[] | null) ?? []
    macosWindows.value = regex ? windows.filter(info => regex.test(info[2])) : windows
  } finally {
    refreshingMacos.value = false
  }
}

function configMacos(windowId: number) {
  ipc.send({
    command: 'configMacos',
    window_id: windowId
  })
}

async function nativeSelectMacos() {
  selectingMacos.value = true
  try {
    const choice = (await ipc.call({
      command: 'showSelect',
      options: macosWindows.value.map((info, index) => {
        return {
          value: index,
          title: `${info[0]} ${info[2]}`,
          subtitle: info[1]
        }
      })
    })) as number | null
    if (typeof choice === 'number') {
      configMacos(Number(macosWindows.value[choice]![0]))
    }
  } finally {
    selectingMacos.value = false
  }
}

// ============ Linux ============

const linuxMeta = computed(() => {
  return (
    (
      currentControllerMeta.value as {
        linux?: { screencap?: string; input?: string; pipewire_source?: string }
      } | null
    )?.linux ?? {}
  )
})

// 与 buildControllerRuntime 的默认值保持一致（interface.json 未声明时按 Wlr 处理）
const linuxScreencap = computed(() => linuxMeta.value.screencap ?? 'Wlr')
const linuxInput = computed(() => linuxMeta.value.input ?? 'Wlr')

const needGamescope = computed(() => {
  return (
    (linuxScreencap.value === 'PipeWire' && linuxMeta.value.pipewire_source !== 'Portal') ||
    linuxInput.value === 'Libei'
  )
})

const needWlrSocket = computed(() => {
  return linuxScreencap.value === 'Wlr' || linuxInput.value === 'Wlr'
})

const needUInputSize = computed(() => {
  return linuxInput.value === 'UInput'
})

function configLinux(linux: {
  display_no?: number
  wlr_socket_path?: string
  uinput_screen_width?: number
  uinput_screen_height?: number
}) {
  ipc.send({
    command: 'configLinux',
    linux: {
      ...hostState.value.interfaceConfigJson?.linux,
      ...linux
    }
  })
}

const gamescopeInstances = ref<maa.GamescopeInstance[]>([])

const refreshingGamescope = ref(false)
const selectingGamescope = ref(false)

const gamescopeOptions = computed(() => {
  return gamescopeInstances.value.map((info, index) => {
    return {
      value: index,
      label: `Display ${info[0]}`
    } satisfies SelectMixedOption
  })
})

async function refreshGamescope() {
  refreshingGamescope.value = true
  try {
    gamescopeInstances.value =
      ((await ipc.call({
        command: 'refreshGamescope'
      })) as maa.GamescopeInstance[] | null) ?? []
  } finally {
    refreshingGamescope.value = false
  }
}

function configGamescope(index: number) {
  const opt = gamescopeInstances.value[index]!
  configLinux({
    display_no: opt[0]
  })
}

async function nativeSelectGamescope() {
  selectingGamescope.value = true
  try {
    const choice = (await ipc.call({
      command: 'showSelect',
      options: gamescopeInstances.value.map((info, index) => {
        return {
          value: index,
          title: `Display ${info[0]}`,
          subtitle: info[2]
        }
      })
    })) as number | null
    if (typeof choice === 'number') {
      configGamescope(choice)
    }
  } finally {
    selectingGamescope.value = false
  }
}

const wlrCompositors = ref<maa.WlRootsCompositor[]>([])

const refreshingWlrCompositor = ref(false)
const selectingWlrCompositor = ref(false)

const wlrCompositorOptions = computed(() => {
  return wlrCompositors.value.map((info, index) => {
    return {
      value: index,
      label: info[2]
    } satisfies SelectMixedOption
  })
})

const currWlrCompositor = computed(() => {
  return wlrCompositors.value.find(
    info => info[1] === hostState.value.interfaceConfigJson?.linux?.wlr_socket_path
  )
})

async function refreshWlrCompositor() {
  refreshingWlrCompositor.value = true
  try {
    wlrCompositors.value =
      ((await ipc.call({
        command: 'refreshWlrCompositor'
      })) as maa.WlRootsCompositor[] | null) ?? []
  } finally {
    refreshingWlrCompositor.value = false
  }
}

function configWlrCompositor(index: number) {
  const opt = wlrCompositors.value[index]!
  configLinux({
    wlr_socket_path: opt[1]
  })
}

async function nativeSelectWlrCompositor() {
  selectingWlrCompositor.value = true
  try {
    const choice = (await ipc.call({
      command: 'showSelect',
      options: wlrCompositors.value.map((info, index) => {
        return {
          value: index,
          title: info[2],
          subtitle: info[1]
        }
      })
    })) as number | null
    if (typeof choice === 'number') {
      configWlrCompositor(choice)
    }
  } finally {
    selectingWlrCompositor.value = false
  }
}

function uploadImage() {
  ipc.send({
    command: 'uploadImage'
  })
}
</script>

<template>
  <n-card :title="t('maa.control.controller.controller')" size="small">
    <n-select
      :options="controllerOptions"
      :value="currentController"
      @update:value="switchController"
      :placeholder="t('maa.control.controller.select-controller')"
      size="small"
    ></n-select>
  </n-card>

  <template v-if="currentType === 'Adb'">
    <n-card title="ADB" size="small">
      <template #header-extra>
        <n-flex>
          <Tooltip trigger="hover">
            <template #trigger>
              <n-button
                :loading="refreshingAdb"
                :disabled="refreshingAdb || selectingAdb"
                @click="refreshAdb"
                size="small"
              >
                {{ t('maa.control.scan') }}
              </n-button>
            </template>
            {{ t('maa.control.tooltip.scan-adb') }}
          </Tooltip>
          <n-dropdown
            :disabled="refreshingAdb || selectingAdb || adbOptions.length === 0"
            trigger="hover"
            :options="adbOptions"
            @select="configAdb"
            size="small"
          >
            <Tooltip trigger="hover">
              <template #trigger>
                <n-button
                  :loading="selectingAdb"
                  :disabled="refreshingAdb || selectingAdb || adbOptions.length === 0"
                  size="small"
                  @click="nativeSelectAdb"
                >
                  {{ t('maa.control.controller.device-list') }}
                </n-button>
              </template>
              {{ t('maa.control.tooltip.device-list-adb') }}
            </Tooltip>
          </n-dropdown>
        </n-flex>
      </template>
      <n-flex v-if="hostState.interfaceConfigJson?.adb" vertical>
        <span> {{ hostState.interfaceConfigJson.adb.adb_path }} </span>
        <span> {{ hostState.interfaceConfigJson.adb.address }} </span>
        <n-button
          text
          size="small"
          class="raw-config-toggle"
          @click="showAdbConfig = !showAdbConfig"
        >
          {{ showAdbConfig ? '▾' : '▸' }}
          {{ t('maa.control.controller.raw-config') }}
        </n-button>
        <json-code
          v-if="showAdbConfig"
          :code="JSON.stringify(hostState.interfaceConfigJson.adb.config, null, 4)"
          max-height="260px"
        ></json-code>
      </n-flex>
    </n-card>
  </template>
  <template v-if="currentType === 'Win32'">
    <n-card title="Win32" size="small">
      <template #header-extra>
        <n-flex>
          <Tooltip trigger="hover">
            <template #trigger>
              <n-button
                :loading="refreshingDesktop"
                :disabled="refreshingDesktop || selectingDesktop"
                @click="refreshDesktop"
                size="small"
              >
                {{ t('maa.control.scan') }}
              </n-button>
            </template>
            {{ t('maa.control.tooltip.scan-desktop') }}
          </Tooltip>
          <n-popselect
            :disabled="refreshingDesktop || selectingDesktop || desktopOptions.length === 0"
            trigger="hover"
            :options="desktopOptions"
            @update:value="v => configDesktop('win32', v)"
            size="small"
            scrollable
          >
            <Tooltip trigger="hover">
              <template #trigger>
                <n-button
                  :loading="selectingDesktop"
                  :disabled="refreshingDesktop || selectingDesktop || desktopOptions.length === 0"
                  size="small"
                  @click="nativeSelectDesktop('win32')"
                >
                  {{ t('maa.control.controller.window-list') }}
                </n-button>
              </template>
              {{ t('maa.control.tooltip.window-list-win32') }}
            </Tooltip>
          </n-popselect>
        </n-flex>
      </template>
      <n-flex v-if="hostState.interfaceConfigJson?.win32" vertical>
        <span> {{ hostState.interfaceConfigJson.win32.hwnd }} </span>
        <template v-if="currDeviceWin32">
          <span> {{ currDeviceWin32[1] }} </span>
          <span> {{ currDeviceWin32[2] }} </span>
        </template>
      </n-flex>
    </n-card>
  </template>
  <template v-if="currentType === 'PlayCover'">
    <n-card title="PlayCover" size="small">
      <n-flex vertical>
        <n-input
          :value="hostState.interfaceConfigJson?.playcover?.address"
          @update:value="configPlayCover"
          placeholder="address"
          size="small"
        ></n-input>
      </n-flex>
    </n-card>
  </template>
  <template v-if="currentType === 'IOS'">
    <n-card title="iOS" size="small">
      <template #header-extra>
        <n-flex>
          <Tooltip trigger="hover">
            <template #trigger>
              <n-button
                :loading="refreshingIos"
                :disabled="refreshingIos || selectingIos"
                @click="refreshIos"
                size="small"
              >
                {{ t('maa.control.scan') }}
              </n-button>
            </template>
            {{ t('maa.control.tooltip.scan-ios') }}
          </Tooltip>
          <n-popselect
            :disabled="refreshingIos || selectingIos || iosOptions.length === 0"
            trigger="hover"
            :options="iosOptions"
            @update:value="v => configIos(iosDevices[v]![1])"
            size="small"
            scrollable
          >
            <Tooltip trigger="hover">
              <template #trigger>
                <n-button
                  :loading="selectingIos"
                  :disabled="refreshingIos || selectingIos || iosOptions.length === 0"
                  size="small"
                  @click="nativeSelectIos"
                >
                  {{ t('maa.control.controller.device-list') }}
                </n-button>
              </template>
              {{ t('maa.control.tooltip.device-list-ios') }}
            </Tooltip>
          </n-popselect>
        </n-flex>
      </template>
      <n-flex vertical>
        <span>{{ t('maa.control.ios.udid') }}: {{ iosUdid || '-' }}</span>
        <template v-if="currIosDevice">
          <span>{{ currIosDevice[0] }}</span>
          <span>{{ currIosDevice[4] }}</span>
        </template>
        <n-text v-if="iosMeta.connection" depth="3">
          {{ t('maa.control.ios.connection') }}: {{ iosMeta.connection }}
        </n-text>
        <n-text v-if="iosMeta.screencap" depth="3">
          {{ t('maa.control.ios.screencap') }}: {{ iosMeta.screencap }}
        </n-text>
      </n-flex>
    </n-card>
  </template>
  <template v-if="currentType === 'MacOS'">
    <n-card title="MacOS" size="small">
      <template #header-extra>
        <n-flex>
          <Tooltip trigger="hover">
            <template #trigger>
              <n-button
                :loading="refreshingMacos"
                :disabled="refreshingMacos || selectingMacos"
                @click="refreshMacos"
                size="small"
              >
                {{ t('maa.control.scan') }}
              </n-button>
            </template>
            {{ t('maa.control.tooltip.scan-macos') }}
          </Tooltip>
          <n-popselect
            :disabled="refreshingMacos || selectingMacos || macosOptions.length === 0"
            trigger="hover"
            :options="macosOptions"
            @update:value="v => configMacos(Number(macosWindows[v]![0]))"
            size="small"
            scrollable
          >
            <Tooltip trigger="hover">
              <template #trigger>
                <n-button
                  :loading="selectingMacos"
                  :disabled="refreshingMacos || selectingMacos || macosOptions.length === 0"
                  size="small"
                  @click="nativeSelectMacos"
                >
                  {{ t('maa.control.controller.window-list') }}
                </n-button>
              </template>
              {{ t('maa.control.tooltip.window-list-macos') }}
            </Tooltip>
          </n-popselect>
        </n-flex>
      </template>
      <n-flex vertical>
        <span
          >{{ t('maa.control.macos.window') }}:
          {{ hostState.interfaceConfigJson?.macos?.window_id ?? '-' }}</span
        >
        <template v-if="currMacosWindow">
          <span>{{ currMacosWindow[1] }}</span>
          <span>{{ currMacosWindow[2] }}</span>
        </template>
        <n-text v-if="macosMeta.title_regex" depth="3">
          {{ t('maa.control.macos.title-regex') }}: {{ macosMeta.title_regex }}
        </n-text>
        <n-text v-if="macosMeta.screencap" depth="3">
          {{ t('maa.control.macos.screencap') }}: {{ macosMeta.screencap }}
        </n-text>
        <n-text v-if="macosMeta.input" depth="3">
          {{ t('maa.control.macos.input') }}: {{ macosMeta.input }}
        </n-text>
      </n-flex>
    </n-card>
  </template>
  <template v-if="currentType === 'Gamepad'">
    <n-card title="Gamepad" size="small">
      <template #header-extra>
        <n-flex>
          <Tooltip trigger="hover">
            <template #trigger>
              <n-button
                :loading="refreshingDesktop"
                :disabled="refreshingDesktop || selectingDesktop"
                @click="refreshDesktop"
                size="small"
              >
                {{ t('maa.control.scan') }}
              </n-button>
            </template>
            {{ t('maa.control.tooltip.scan-desktop') }}
          </Tooltip>
          <n-popselect
            :disabled="refreshingDesktop || selectingDesktop || desktopOptions.length === 0"
            trigger="hover"
            :options="desktopOptions"
            @update:value="v => configDesktop('gamepad', v)"
            size="small"
            scrollable
          >
            <Tooltip trigger="hover">
              <template #trigger>
                <n-button
                  :loading="selectingDesktop"
                  :disabled="refreshingDesktop || selectingDesktop || desktopOptions.length === 0"
                  size="small"
                  @click="nativeSelectDesktop('gamepad')"
                >
                  {{ t('maa.control.controller.window-list') }}
                </n-button>
              </template>
              {{ t('maa.control.tooltip.window-list-gamepad') }}
            </Tooltip>
          </n-popselect>
        </n-flex>
      </template>
      <n-flex v-if="hostState.interfaceConfigJson?.gamepad" vertical>
        <span> {{ hostState.interfaceConfigJson.gamepad.hwnd }} </span>
        <template v-if="currDeviceGamepad">
          <span> {{ currDeviceGamepad[1] }} </span>
          <span> {{ currDeviceGamepad[2] }} </span>
        </template>
      </n-flex>
    </n-card>
  </template>
  <template v-if="currentType === 'Linux'">
    <n-card title="Linux" size="small">
      <n-flex v-if="linuxMeta.pipewire_source === 'Portal'" vertical>
        <n-text depth="3">{{ t('maa.control.linux.portal-unsupported') }}</n-text>
      </n-flex>
      <template v-if="needGamescope">
        <n-card title="Gamescope" size="small" embedded>
          <template #header-extra>
            <n-flex>
              <Tooltip trigger="hover">
                <template #trigger>
                  <n-button
                    :loading="refreshingGamescope"
                    :disabled="refreshingGamescope || selectingGamescope"
                    @click="refreshGamescope"
                    size="small"
                  >
                    {{ t('maa.control.scan') }}
                  </n-button>
                </template>
                {{ t('maa.control.tooltip.scan-gamescope') }}
              </Tooltip>
              <n-popselect
                :disabled="
                  refreshingGamescope || selectingGamescope || gamescopeOptions.length === 0
                "
                trigger="hover"
                :options="gamescopeOptions"
                @update:value="configGamescope"
                size="small"
              >
                <Tooltip trigger="hover">
                  <template #trigger>
                    <n-button
                      :loading="selectingGamescope"
                      :disabled="
                        refreshingGamescope || selectingGamescope || gamescopeOptions.length === 0
                      "
                      size="small"
                      @click="nativeSelectGamescope"
                    >
                      {{ t('maa.control.controller.display-list') }}
                    </n-button>
                  </template>
                  {{ t('maa.control.tooltip.display-list-gamescope') }}
                </Tooltip>
              </n-popselect>
            </n-flex>
          </template>
          <n-flex v-if="hostState.interfaceConfigJson?.linux?.display_no !== undefined" vertical>
            <span>
              {{ t('maa.control.linux.display-no') }}:
              {{ hostState.interfaceConfigJson.linux.display_no }}
            </span>
          </n-flex>
        </n-card>
      </template>
      <n-card v-if="needWlrSocket" title="Wlr" size="small" embedded>
        <template #header-extra>
          <n-flex>
            <Tooltip trigger="hover">
              <template #trigger>
                <n-button
                  :loading="refreshingWlrCompositor"
                  :disabled="refreshingWlrCompositor || selectingWlrCompositor"
                  @click="refreshWlrCompositor"
                  size="small"
                >
                  {{ t('maa.control.scan') }}
                </n-button>
              </template>
              {{ t('maa.control.tooltip.scan-wlr-compositor') }}
            </Tooltip>
            <n-popselect
              :disabled="
                refreshingWlrCompositor ||
                selectingWlrCompositor ||
                wlrCompositorOptions.length === 0
              "
              trigger="hover"
              :options="wlrCompositorOptions"
              @update:value="configWlrCompositor"
              size="small"
            >
              <Tooltip trigger="hover">
                <template #trigger>
                  <n-button
                    :loading="selectingWlrCompositor"
                    :disabled="
                      refreshingWlrCompositor ||
                      selectingWlrCompositor ||
                      wlrCompositorOptions.length === 0
                    "
                    size="small"
                    @click="nativeSelectWlrCompositor"
                  >
                    {{ t('maa.control.controller.compositor-list') }}
                  </n-button>
                </template>
                {{ t('maa.control.tooltip.compositor-list-wlr') }}
              </Tooltip>
            </n-popselect>
          </n-flex>
        </template>
        <n-flex vertical>
          <n-input
            :value="hostState.interfaceConfigJson?.linux?.wlr_socket_path"
            @update:value="v => configLinux({ wlr_socket_path: v })"
            :placeholder="t('maa.control.linux.wlr-socket-placeholder')"
            size="small"
          ></n-input>
          <n-text v-if="currWlrCompositor" depth="3">
            {{ t('maa.control.linux.compositor-matched', currWlrCompositor[2]) }}
          </n-text>
        </n-flex>
      </n-card>
      <n-flex v-if="needUInputSize" vertical>
        <n-input-number
          :value="hostState.interfaceConfigJson?.linux?.uinput_screen_width"
          @update:value="v => configLinux({ uinput_screen_width: v ?? undefined })"
          :placeholder="t('maa.control.linux.uinput-width')"
          size="small"
        ></n-input-number>
        <n-input-number
          :value="hostState.interfaceConfigJson?.linux?.uinput_screen_height"
          @update:value="v => configLinux({ uinput_screen_height: v ?? undefined })"
          :placeholder="t('maa.control.linux.uinput-height')"
          size="small"
        ></n-input-number>
      </n-flex>
    </n-card>
  </template>
  <template v-if="currentType === 'Fixed'">
    <n-card title="VscFixed" size="small">
      <template #header-extra>
        <Tooltip trigger="hover">
          <template #trigger>
            <n-button @click="uploadImage" size="small">
              {{ t('maa.control.upload') }}
            </n-button>
          </template>
          {{ t('maa.control.tooltip.upload-fixed') }}
        </Tooltip>
      </template>
      <n-flex v-if="hostState.interfaceConfigJson?.vscFixed" vertical>
        <span> {{ hostState.interfaceConfigJson.vscFixed.image }} </span>
      </n-flex>
    </n-card>
  </template>
</template>

<style scoped>
.raw-config-toggle {
  align-self: flex-start;
  color: var(--vscode-descriptionForeground, gray);
  font-size: 12px;
}
</style>
