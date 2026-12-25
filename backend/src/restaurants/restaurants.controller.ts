import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  AvailabilityQueryDto,
  ListRestaurantsQueryDto,
} from './dto/restaurant-query.dto';
import { RestaurantAvailabilityDto, RestaurantDto } from './dto/restaurant.dto';
import { RestaurantsService } from './restaurants.service';

@ApiTags('restaurants')
@Controller('restaurants')
export class RestaurantsController {
  constructor(private readonly restaurants: RestaurantsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista lokala, opciono po vrsti, gradu ili pretrazi',
  })
  @ApiOkResponse({ type: [RestaurantDto] })
  findAll(@Query() query: ListRestaurantsQueryDto): Promise<RestaurantDto[]> {
    return this.restaurants.findAll(query);
  }

  @Get(':slug/availability')
  @ApiOperation({ summary: 'Raspored i status stolova za traženi termin' })
  @ApiOkResponse({ type: RestaurantAvailabilityDto })
  @ApiBadRequestResponse({ description: 'Neispravan termin ili trajanje' })
  @ApiNotFoundResponse({ description: 'Restoran ne postoji' })
  getAvailability(
    @Param('slug') slug: string,
    @Query() query: AvailabilityQueryDto,
  ): Promise<RestaurantAvailabilityDto> {
    return this.restaurants.getAvailability(slug, query);
  }
}
