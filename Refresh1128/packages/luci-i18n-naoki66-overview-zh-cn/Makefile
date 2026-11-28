include $(TOPDIR)/rules.mk
PKG_NAME:=luci-i18n-naoki66-overview-zh-cn
PKG_VERSION:=26.324.62514~347cb9b
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0
PKGARCH:=all
include $(INCLUDE_DIR)/package.mk
define Package/luci-i18n-naoki66-overview-zh-cn
 SECTION:=luci
 CATEGORY:=LuCI
 TITLE:=Verified Naoki66 Chinese catalogue
 DEPENDS:=+luci-app-naoki66-overview
endef
define Build/Compile
endef
define Package/luci-i18n-naoki66-overview-zh-cn/install
	$(CP) ./root/* $(1)/
endef
$(eval $(call BuildPackage,luci-i18n-naoki66-overview-zh-cn))
