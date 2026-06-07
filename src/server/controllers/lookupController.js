export function createLookupController(lookupService) {
  return {
    async kandidati(req, res, next) {
      try {
        res.json(await lookupService.kandidati());
      } catch (error) {
        next(error);
      }
    },

    async instruktori(req, res, next) {
      try {
        res.json(await lookupService.instruktori());
      } catch (error) {
        next(error);
      }
    },

    async vozila(req, res, next) {
      try {
        res.json(await lookupService.vozila());
      } catch (error) {
        next(error);
      }
    }
  };
}
