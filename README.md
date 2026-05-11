# Servicio Telematico - Examen 3

## Descripcion
Este proyecto implementa un servicio web usando Flask, desplegado en un contenedor Docker.

## Tecnologias
- Python 3.10
- Flask
- Docker

## Requisitos
- Docker instalado

## Construccion de la imagen
docker build -t examen3-app .

## Ejecucion del contenedor
docker run -p 8080:80 examen3-app

## Acceso al servicio
http://localhost:8080

## Autor
Jose Miguel Cruz Taborda
