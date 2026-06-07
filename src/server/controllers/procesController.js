export function createProcesController(procesService) {
  return {
    async list(req, res, next) {
      try {
        res.json(await procesService.dohvatiProcese());
      } catch (error) {
        next(error);
      }
    },

    async start(req, res, next) {
      try {
        const { kandidatId } = req.body;
        res.status(201).json(await procesService.pokreniProces(Number(kandidatId)));
      } catch (error) {
        next(error);
      }
    },

    async terminTeorija(req, res, next) {
      try {
        res.json(await procesService.zakaziTeoriju(req.params.id));
      } catch (error) {
        next(error);
      }
    },

    async terminVoznja(req, res, next) {
      try {
        res.json(await procesService.zakaziVoznju(req.params.id));
      } catch (error) {
        next(error);
      }
    },

    async prijavaIspit(req, res, next) {
      try {
        await procesService.prijaviNaIspit(req.params.id);
        res.status(204).send();
      } catch (error) {
        next(error);
      }
    },

    async rezultatIspita(req, res, next) {
      try {
        const polozio = req.body.polozio === true || req.body.polozio === 'true';
        await procesService.unesiBrezultatIspita(req.params.id, polozio);
        res.status(204).send();
      } catch (error) {
        next(error);
      }
    },

    async cancel(req, res, next) {
      try {
        await procesService.otkaziProces(req.params.id);
        res.status(204).send();
      } catch (error) {
        next(error);
      }
    }
  };
}
