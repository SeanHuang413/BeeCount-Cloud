from uvicorn.importer import import_from_string


def test_docker_uvicorn_entrypoint():
    from src.main import app

    assert import_from_string("server:app") is app
