FROM node:20-slim
RUN apt-get update && apt-get install -y python3 python3-pip && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY package*.json ./
RUN npm install --legacy-peer-deps
COPY . .
RUN pip3 install --break-system-packages openpyxl pandas
RUN npm run build
RUN mkdir -p data && python3 scripts/import_dataset.py
CMD ["sh", "-c", "python3 server.py & npx next start -p ${PORT:-3000}"]
