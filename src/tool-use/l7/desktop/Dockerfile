# Lesson 7: a throwaway desktop for PlotDesk. Run it with --network none and no host mounts.
FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends xvfb xdotool imagemagick python3 python3-tk fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
RUN useradd -m plotdesk
COPY plotdesk.py start.sh /opt/plotdesk/
USER plotdesk
ENV DISPLAY=:1
CMD ["sh", "/opt/plotdesk/start.sh"]
