#!/bin/sh
# Virtual 1024x768 display, then the app full screen. No window manager: focus follows the pointer.
Xvfb :1 -screen 0 1024x768x24 -nolisten tcp &
sleep 1
exec python3 /opt/plotdesk/plotdesk.py
