include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-naoki66-overview
PKG_VERSION:=2.0.0
PKG_RELEASE:=2201
PKG_LICENSE:=Apache-2.0
LUCI_TITLE:=XG2010G luci-app-naoki66-overview (reviewed R68 integration)
LUCI_DEPENDS:=+kmod-br-netfilter +luci-base +ucode-mod-fs +ucode-mod-uloop
LUCI_PKGARCH:=all
LUCI_MINIFY_JS:=0
LUCI_MINIFY_CSS:=0
LUCI_DEPENDS+= +@KERNEL_DEVMEM +@BUSYBOX_DEFAULT_DEVMEM +@BUSYBOX_CONFIG_DEVMEM

define Package/luci-app-naoki66-overview/conffiles
/etc/config/naoki66-overview
endef

define Build/Prepare/luci-app-naoki66-overview
	find $(PKG_BUILD_DIR)/root -type f -exec chmod 0644 {} \;
	find $(PKG_BUILD_DIR)/root/etc/init.d $(PKG_BUILD_DIR)/root/etc/hotplug.d $(PKG_BUILD_DIR)/root/usr/libexec -type f -exec chmod 0755 {} \; 2>/dev/null || true
endef

include $(TOPDIR)/feeds/luci/luci.mk
# call BuildPackage (LuCI emits the actual package definitions)
