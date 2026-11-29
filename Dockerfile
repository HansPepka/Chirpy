FROM ubuntu:latest

COPY src/ app/
COPY node_modules/ app/
COPY dist/ app/

RUN sudo apt update && npm install && npm run dev
