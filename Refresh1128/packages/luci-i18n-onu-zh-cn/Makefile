include $(TOPDIR)/rules.mk
PKG_NAME:=luci-i18n-onu-zh-cn
PKG_VERSION:=26.329.13759~e3ca310
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0
PKGARCH:=all
include $(INCLUDE_DIR)/package.mk
define Package/luci-i18n-onu-zh-cn
 SECTION:=luci
 CATEGORY:=LuCI
 TITLE:=Verified Naoki66 Chinese catalogue
 DEPENDS:=+luci-app-onu
endef
define Build/Compile
endef
define Package/luci-i18n-onu-zh-cn/install
	$(CP) ./root/* $(1)/
endef
$(eval $(call BuildPackage,luci-i18n-onu-zh-cn))
