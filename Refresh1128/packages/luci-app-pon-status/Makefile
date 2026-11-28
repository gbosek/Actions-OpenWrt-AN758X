include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-pon-status
PKG_VERSION:=0.1.0
PKG_RELEASE:=1601
PKG_LICENSE:=Apache-2.0
LUCI_TITLE:=XG2010G luci-app-pon-status (reviewed R68 integration)
LUCI_DEPENDS:=+airoha-ponctl +luci-base +luci-mod-status
LUCI_PKGARCH:=all
LUCI_MINIFY_JS:=0
LUCI_MINIFY_CSS:=0

define Build/Prepare/luci-app-pon-status
	find $(PKG_BUILD_DIR)/root -type f -exec chmod 0644 {} \;
	find $(PKG_BUILD_DIR)/root/etc/init.d $(PKG_BUILD_DIR)/root/etc/hotplug.d $(PKG_BUILD_DIR)/root/usr/libexec -type f -exec chmod 0755 {} \; 2>/dev/null || true
endef

include $(TOPDIR)/feeds/luci/luci.mk
# call BuildPackage (LuCI emits the actual package definitions)
