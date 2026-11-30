import * as abonoClienteService from '../services/abonoCliente.service.js';

export async function listar(_req, res, next) {
  try {
    res.json(await abonoClienteService.listar());
  } catch (error) {
    next(error);
  }
}

export async function enviarComprobante(req, res, next) {
  try {
    res.json(await abonoClienteService.enviarComprobante(req.params.id));
  } catch (error) {
    next(error);
  }
}

export async function registrar(req, res, next) {
  try {
    res.status(201).json(await abonoClienteService.registrar(req.body));
  } catch (error) {
    next(error);
  }
}

export async function enviarContrato(req, res, next) {
  try {
    res.json(await abonoClienteService.enviarContrato(req.params.id));
  } catch (error) {
    next(error);
  }
}

export async function confirmarEvento(req, res, next) {
  try {
    res.json(await abonoClienteService.confirmarEvento(req.params.id, req.body));
  } catch (error) {
    next(error);
  }
}
