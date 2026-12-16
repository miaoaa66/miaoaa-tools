<template>
  <div class="layout">
    <aside class="layout-sider">
      <div class="logo">
        <div class="logo-brand" @click="handleLogoClick">
          <img alt="logo" src="@/assets/imgs/logo.png" width="32" height="32" />
          <span class="logo-text">Miaoaa Tools</span>
        </div>
        <div class="logo-actions">
          <MenuSearch />
          <button
            class="theme-toggle"
            :title="isDark ? '切换到亮色主题' : '切换到暗色主题'"
            @click.stop="toggleTheme"
          >
            <el-icon :size="18">
              <Sunny v-if="isDark" />
              <Moon v-else />
            </el-icon>
          </button>
          <el-popover placement="bottom" :width="200" trigger="click">
            <template #reference>
              <button
                class="theme-toggle"
                title="主题颜色"
                @click.stop
              >
                <div class="color-indicator" :style="{ backgroundColor: themeColor }"></div>
              </button>
            </template>
            <div class="color-picker-panel">
              <div class="color-picker-title">选择主题颜色</div>
              <div class="color-options">
                <div
                  v-for="color in themeColors"
                  :key="color.value"
                  class="color-option"
                  :class="{ active: themeColor === color.value }"
                  :style="{ backgroundColor: color.value }"
                  :title="color.name"
                  @click="setThemeColor(color.value)"
                ></div>
              </div>
            </div>
          </el-popover>
        </div>
      </div>
      <el-menu
        :default-active="activeMenu"
        router
        class="side-menu"
        :background-color="'var(--sidebar-bg)'"
        :text-color="'var(--sidebar-text)'"
        :active-text-color="'var(--sidebar-text-active)'"
      >
        <template v-for="item in menuList" :key="item.key">
          <el-sub-menu v-if="item.children" :index="item.key">
            <template #title>
              <el-icon v-if="item.icon">
                <component :is="item.icon" />
              </el-icon>
              <span>{{ item.label }}</span>
            </template>
            <el-menu-item v-for="child in item.children" :key="child.key" :index="child.key">
              {{ child.label }}
            </el-menu-item>
          </el-sub-menu>
          <el-menu-item v-else :index="item.key">
            <el-icon v-if="item.icon">
              <component :is="item.icon" />
            </el-icon>
            <span>{{ item.label }}</span>
          </el-menu-item>
        </template>
      </el-menu>
      <div class="sidebar-footer">
        <span class="sidebar-version" title="当前版本">v{{ appVersion }}</span>
        <a
          class="sidebar-feedback"
          href="https://gitee.com/miaoaa66/miaoaa-tools/issues"
          target="_blank"
          rel="noopener noreferrer"
        >
          意见反馈
        </a>
      </div>
    </aside>
    <main class="layout-content" ref="contentRef">
      <FullscreenButton :target="contentRef" />
      <RouterView />
    </main>
  </div>
</template>

<script setup>
import { RouterView } from 'vue-router'
import { useRoute, useRouter } from 'vue-router'
import { computed, ref } from 'vue'
import { Sunny, Moon } from '@element-plus/icons-vue'
import { menuList } from '@/menu'
import { useThemeStore, themeColors } from '@/stores/theme'
import FullscreenButton from '@/components/FullscreenButton/FullscreenButton.vue'
import MenuSearch from '@/components/MenuSearch/MenuSearch.vue'

const route = useRoute()
const router = useRouter()
const themeStore = useThemeStore()

const isDark = computed(() => themeStore.isDark)
const toggleTheme = () => themeStore.toggleTheme()
const themeColor = computed(() => themeStore.themeColor)
const setThemeColor = (color) => themeStore.setThemeColor(color)

const activeMenu = computed(() => route.path)

// 构建时由 vite.config.js 注入，取自 package.json 的 version
const appVersion = __APP_VERSION__

const handleLogoClick = () => {
  router.push('/')
}

// 主内容区 DOM 引用，作为全屏按钮的目标
const contentRef = ref(null)
</script>

<style scoped>
.layout {
  display: flex;
  height: 100vh;
}

.layout-sider {
  width: 260px;
  background-color: var(--sidebar-bg);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}

.logo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  height: 56px;
  padding: 0 20px;
  color: var(--sidebar-logo-text);
  font-weight: 600;
  font-size: 16px;
  border-bottom: 1px solid var(--sidebar-logo-border);
}

/* 仅 logo 图标 + 文字区域可点击返回首页，横条空白处不响应 */
.logo-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  cursor: pointer;
}

.logo-brand img {
  flex-shrink: 0;
}

.logo-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

/* 右侧操作区固定宽度，不参与收缩，保证图标按钮始终贴右 */
.logo-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.theme-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 6px;
  background-color: var(--toggle-bg);
  color: var(--sidebar-logo-text);
  cursor: pointer;
  transition: background-color 0.2s ease;
  padding: 0;
}

.theme-toggle:hover {
  background-color: var(--toggle-bg-hover);
}

.color-indicator {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.3);
}

.color-picker-panel {
  padding: 8px;
}

.color-picker-title {
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 12px;
  color: var(--content-text);
}

.color-options {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}

.color-option {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  cursor: pointer;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
  border: 2px solid transparent;
}

.color-option:hover {
  transform: scale(1.1);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

.color-option.active {
  border: 2px solid var(--content-text);
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.5);
}

.side-menu {
  flex: 1;
  border-right: none;
  overflow-y: auto;
}

.side-menu:not(.el-menu--collapse) {
  /* width: 220px; */
}

.sidebar-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  padding: 10px 20px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--sidebar-text);
  border-top: 1px solid var(--sidebar-logo-border);
  user-select: none;
}

.sidebar-version,
.sidebar-feedback {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sidebar-feedback {
  flex-shrink: 0;
  color: inherit;
  text-decoration: none;
  transition: color 0.2s ease;
}

.sidebar-feedback:hover {
  color: var(--sidebar-text-active);
}

/* 二级菜单文本与一级菜单（图标后）文本左对齐：20(padding) + 24(icon) + 5(gap) = 49px */
.side-menu :deep(.el-sub-menu .el-menu-item) {
  padding-left: 49px !important;
}

.side-menu :deep(.el-menu-item.is-active) {
  background-color: var(--menu-active-bg) !important;
  color: #ffffff !important;
}

.side-menu :deep(.el-menu-item.is-active:hover) {
  background-color: var(--menu-active-bg) !important;
  color: #ffffff !important;
}

.layout-content {
  flex: 1;
  padding: 20px;
  background-color: var(--content-bg);
  color: var(--content-text);
  overflow-y: auto;
  transition: background-color 0.3s ease, color 0.3s ease;
}
</style>
