include $(TOPDIR)/rules.mk

PKG_NAME:=xg2010g-net-tuning
PKG_VERSION:=1
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-only

include $(INCLUDE_DIR)/package.mk

define Package/xg2010g-net-tuning
  SECTION:=net
  CATEGORY:=Network
  TITLE:=Gemtek XG2010G network defaults
  DEPENDS:=@TARGET_airoha_an7581 +firewall4 +zram-swap
endef

define Build/Compile
endef

define Package/xg2010g-net-tuning/install
	$(INSTALL_DIR) $(1)/etc/sysctl.d $(1)/etc/uci-defaults
	$(INSTALL_DATA) ./files/90-xg2010g-network.conf $(1)/etc/sysctl.d/
	$(INSTALL_BIN) ./files/98-xg2010g-zram $(1)/etc/uci-defaults/
	$(INSTALL_DIR) $(1)/usr/share/nftables.d/chain-post/raw_prerouting
	$(INSTALL_DIR) $(1)/usr/share/nftables.d/chain-post/raw_output
	$(INSTALL_DATA) ./files/discovery-prerouting.nft $(1)/usr/share/nftables.d/chain-post/raw_prerouting/40-xg2010g-discovery.nft
	$(INSTALL_DATA) ./files/discovery-output.nft $(1)/usr/share/nftables.d/chain-post/raw_output/40-xg2010g-discovery.nft
endef

$(eval $(call BuildPackage,xg2010g-net-tuning))
