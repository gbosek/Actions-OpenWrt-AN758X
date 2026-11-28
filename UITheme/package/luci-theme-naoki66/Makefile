include $(TOPDIR)/rules.mk

PKG_NAME:=luci-theme-naoki66
PKG_VERSION:=0.2.0
PKG_RELEASE:=101
PKG_LICENSE:=Apache-2.0 GPL-3.0-or-later

LUCI_TITLE:=Naoki66 Carbon/Vantage UI, XG2010G compatibility port
LUCI_DEPENDS:=+luci-base +rpcd-mod-file +rpcd-mod-iwinfo +rpcd-mod-ucode +ucode-mod-fs +ucode-mod-nl80211 +ucode-mod-rtnl +ucode-mod-ubus +ucode-mod-uci
LUCI_PKGARCH:=all
# These are the actual shipped theme sources/assets, including its catalogue.
LUCI_MINIFY_JS:=0
LUCI_MINIFY_CSS:=0
LUCI_MINIFY_UT:=0

define Package/luci-theme-naoki66/conffiles
/etc/config/naoki66
/etc/config/vantage
endef

include $(TOPDIR)/feeds/luci/luci.mk
# call BuildPackage (required by the package metadata scanner)
