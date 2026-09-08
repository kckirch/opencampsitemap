LEAFLET_VERSION = 1.9.4
LOCATECONTROL_VERSION = 0.90.1

CONTAINERNAME=campmap-srv

all: lang markers other-icons/favicon.ico leaflet leaflet-plugins/locatecontrol sidebar-v2/css/leaflet-sidebar.css fonts cbuild

lang markers:
	$(MAKE) -C $@

.PHONY: all lang markers

leaflet-$(LEAFLET_VERSION).zip:
	wget -O leaflet-$(LEAFLET_VERSION).zip https://github.com/Leaflet/Leaflet/releases/download/v$(LEAFLET_VERSION)/leaflet.zip

leaflet@$(LEAFLET_VERSION)/leaflet.css: leaflet-$(LEAFLET_VERSION).zip
	mkdir -p leaflet@$(LEAFLET_VERSION)
	unzip -d leaflet@$(LEAFLET_VERSION) $<
	touch $@

leaflet: leaflet@$(LEAFLET_VERSION)/leaflet.css
	ln -sf leaflet@$(LEAFLET_VERSION)/dist leaflet

leaflet-locatecontrol-$(LOCATECONTROL_VERSION).zip:
	wget -O $@ https://github.com/domoritz/leaflet-locatecontrol/archive/refs/tags/v$(LOCATECONTROL_VERSION).zip

leaflet-plugins/leaflet-locatecontrol-$(LOCATECONTROL_VERSION)/dist/L.Control.Locate.min.js: leaflet-locatecontrol-$(LOCATECONTROL_VERSION).zip
	unzip -d leaflet-plugins $< 'leaflet-locatecontrol-$(LOCATECONTROL_VERSION)/dist/*' 'leaflet-locatecontrol-$(LOCATECONTROL_VERSION)/LICENSE.md'
	touch $@

leaflet-plugins/locatecontrol: leaflet-plugins/leaflet-locatecontrol-$(LOCATECONTROL_VERSION)/dist/L.Control.Locate.min.js
	ln -sfn leaflet-locatecontrol-$(LOCATECONTROL_VERSION) $@

sidebar-v2/css/leaflet-sidebar.css:
	git clone https://github.com/turbo87/sidebar-v2/

v4.7.0.zip:
	wget https://github.com/FortAwesome/Font-Awesome/archive/v4.7.0.zip

font-awesome-4.7.0/css/font-awesome.min.css: v4.7.0.zip
	unzip $<
	mv Font-Awesome-4.7.0 font-awesome-4.7.0
	touch $@

fonts: font-awesome-4.7.0/css/font-awesome.min.css
	ln -s font-awesome-4.7.0/fonts fonts

other-icons/favicon.ico: other-icons/favicon.png
	convert other-icons/favicon.png other-icons/favicon.ico
other-icons/favicon.png:
	inkscape other-icons/favicon.svg --export-type=png -o other-icons/favicon.png 2>/dev/null

# build nodejs container
cimageid := $(shell podman images -q $(CONTAINERNAME))
cbuild: Containerfile
ifeq ($(cimageid),)
	-podman rm -f $(CONTAINERNAME)
	-podman rmi $(CONTAINERNAME)
	podman build -t $(CONTAINERNAME) .
endif

clean:
	rm -f other-icons/favicon.png other-icons/favicon.ico
	rm -rf Font-Awesome*
	rm -f fonts leaflet
	make -C lang clean
	make -C markers clean
	podman rmi -f $(CONTAINERNAME)

mrproper:
	rm *.zip

