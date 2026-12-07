FROM node:20-alpine
WORKDIR /app
COPY . .
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
# Pass the key at run time, never bake it into the image:
#   docker run -e ANTHROPIC_API_KEY=... -p 3000:3000 oauth-path
CMD ["node", "server.js"]
