# Servicio Telemático - Examen 3

## Descripción
Este proyecto implementa un servicio web interactivo desarrollado con Flask, desplegado mediante contenedorización usando Docker.

La aplicación consiste en un juego web tipo arcade llamado Neon Dodge, donde el usuario debe esquivar obstáculos y acumular puntaje en tiempo real.

---

## Tecnologías Utilizadas
- Python 3.10  
- Flask  
- Docker  
- HTML, CSS, JavaScript (Canvas)

---

## Requisitos
Antes de ejecutar el proyecto, se debe tener instalado:

- Docker

---

## Construcción de la imagen Docker

Ejecutar el siguiente comando en la raíz del proyecto:

```bash
docker build -t examen3-app .

# Ejecución del contenedor

Una vez construida la imagen, ejecutar:

```bash
docker run -p 8080:80 examen3-app

Esto iniciará el servicio dentro de un contenedor Docker.

#Acceso al servicio

```bash
Después de ejecutar el contenedor, el servicio estará disponible en el navegador en:

http://localhost:8080

#AUTOR

José Miguel Cruz Taborda
