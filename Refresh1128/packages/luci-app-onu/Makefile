include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-onu
PKG_VERSION:=0.1.0
PKG_RELEASE:=6901
PKG_LICENSE:=Apache-2.0
LUCI_TITLE:=XG2010G luci-app-onu (reviewed R68 integration)
LUCI_DEPENDS:=+airoha-ponctl +airoha-pond +firewall4 +flock +ip-bridge +ip-full +jshn +jsonfilter +kmod-nf-conntrack-bridge +kmod-nft-bridge +kmod-nft-offload +luci-base +mtd +nand-utils +omcproxy +ppp-mod-pppoe +pppoe-discovery +tcpdump +ubi-utils
LUCI_PKGARCH:=all
LUCI_MINIFY_JS:=0
LUCI_MINIFY_CSS:=0

define Package/luci-app-onu/conffiles
/etc/config/onu-internet
/etc/config/onu-iptv
/etc/config/onu-voice
endef

define Build/Prepare/luci-app-onu
	find $(PKG_BUILD_DIR)/root -type f -exec chmod 0644 {} \;
	find $(PKG_BUILD_DIR)/root/etc/init.d $(PKG_BUILD_DIR)/root/etc/hotplug.d $(PKG_BUILD_DIR)/root/usr/libexec -type f -exec chmod 0755 {} \; 2>/dev/null || true
endef

include $(TOPDIR)/feeds/luci/luci.mk
# call BuildPackage (LuCI emits the actual package definitions)
